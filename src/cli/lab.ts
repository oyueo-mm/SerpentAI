// Parallel evaluation and tuning of the Apex planner (worker threads over the RL environment).
//   node dist-node/lab.mjs eval --policy apex --scenarios D-mixed,mpc-heavy --episodes 40 [--seed 800000] [--params f.json] [--rules slither-like]
//   node dist-node/lab.mjs tune --gens 20 --pop 12 --episodes 12 --out params.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { LearnerEnv, type EpisodeInfo } from '../../rl/bridge/envs';
import { ApexPolicy } from '../ai/apex';
import { DEFAULT_APEX, DEFAULT_BUDGET, type ApexBudget, type ApexParams } from '../ai/apex/planner';
import { createPolicy } from '../ai/registry';
import { RULE_PROFILES } from '../sim/profiles';
import { Rng } from '../sim/rng';
import { meanCI, wilson } from '../sim/stats';
import { loadModelDir } from './models';

export const LAB_OPPONENTS: Record<string, string[]> = {
  'D-mixed': ['greedy', 'greedy', 'survival', 'survival', 'aggressive', 'aggressive', 'potential', 'potential', 'hybrid', 'hybrid', 'mpc-lite'],
  'mpc-heavy': ['mpc', 'mpc', 'mpc', 'hybrid', 'hybrid', 'greedy'],
  swarm: ['greedy', 'greedy', 'greedy', 'greedy', 'greedy', 'greedy', 'random', 'random', 'random', 'random', 'random', 'random'],
  // Crowded with strong opponents: MPC, the published PPO models and earlier Apex planners.
  elite: ['mpc', 'mpc', 'mpc', 'ppo-bc-v1', 'ppo-dagger-v1', 'ppo-random-v1', 'aggressive', 'hybrid', 'apex-base', 'apex-base'],
};

interface Job { key: number; budget?: ApexBudget; policy: string; params?: ApexParams; scenario: string; seed: number; steps: number; rules?: string; delay?: number }
interface Done { key: number; info: EpisodeInfo; ms: number }

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

function runJob(j: Job, models: ReturnType<typeof loadModelDir>): Done {
  const env = new LearnerEnv({ scenario: 'D-mixed', opponents: LAB_OPPONENTS[j.scenario], maxSteps: j.steps, rules: j.rules ? RULE_PROFILES[j.rules] : undefined, learnerPolicy: 'random', actionDelay: j.delay }, models);
  env.setLearner(j.params || j.budget ? new ApexPolicy(j.params, 'apex', j.budget) : createPolicy(j.policy, models));
  env.reset(j.seed);
  const t0 = performance.now();
  for (;;) {
    const r = env.step(8);
    if (r.info) return { key: j.key, info: r.info, ms: (performance.now() - t0) / r.info.l };
  }
}

class Pool {
  private workers: Worker[];
  constructor(n: number) {
    this.workers = Array.from({ length: n }, () => new Worker(new URL(import.meta.url), { workerData: { models: arg('models', 'public/models') } }));
  }
  run(jobs: Job[], onDone?: (d: Done) => void): Promise<Done[]> {
    return new Promise((resolve, reject) => {
      const out: Done[] = [];
      let next = 0;
      for (const w of this.workers) {
        w.removeAllListeners();
        w.on('error', reject);
        w.on('message', (d: Done) => {
          out.push(d); onDone?.(d);
          if (next < jobs.length) w.postMessage(jobs[next++]);
          else if (out.length === jobs.length) resolve(out);
        });
        if (next < jobs.length) w.postMessage(jobs[next++]);
      }
    });
  }
  close(): void { for (const w of this.workers) void w.terminate(); }
}

const f = (x: { mean: number; lo: number; hi: number }, d = 1) => `${x.mean.toFixed(d)} [${x.lo.toFixed(d)}, ${x.hi.toFixed(d)}]`;

async function evaluate(pool: Pool): Promise<void> {
  const policies = arg('policy', 'apex')!.split(','), scen = arg('scenarios', 'D-mixed')!.split(','), n = Number(arg('episodes', '40')), seed = Number(arg('seed', '800000'));
  const steps = Math.round(Number(arg('seconds', '120')) * 10), rules = arg('rules');
  const file = arg('params');
  const params = file ? ({ ...DEFAULT_APEX, ...JSON.parse(readFileSync(file, 'utf8')) } as ApexParams) : undefined;
  const budget = arg('budget') ? ({ ...DEFAULT_BUDGET, ...JSON.parse(arg('budget')!) } as ApexBudget) : undefined;
  const jobs: Job[] = [], meta: { policy: string; scenario: string }[] = [];
  for (const scenario of scen) for (const policy of policies) {
    if (!LAB_OPPONENTS[scenario]) throw new Error(`unknown scenario ${scenario}`);
    for (let i = 0; i < n; i++) jobs.push({ key: meta.length, policy, params: policy === 'apex' ? params : undefined, budget: policy === 'apex' ? budget : undefined, scenario, seed: seed + i, steps, rules, delay: Number(arg('delay', '0')) });
    meta.push({ policy, scenario });
  }
  const res = await pool.run(jobs);
  const report = meta.map((m, k) => {
    const rs = res.filter((r) => r.key === k).sort((a, b) => a.info.seed - b.info.seed), es = rs.map((r) => r.info);
    return {
      ...m, episodes: es.length, return: meanCI(es.map((e) => e.r)), survivalS: meanCI(es.map((e) => e.survivalS), 0), deathRate: wilson(es.filter((e) => e.death).length, es.length),
      maxLength: meanCI(es.map((e) => e.maxLength), 0), eaten: meanCI(es.map((e) => e.eaten), 0), kills: meanCI(es.map((e) => e.kills), 0), msPerStep: meanCI(rs.map((r) => r.ms), 0).mean,
      deaths: es.reduce((a, e) => { if (e.death) a[e.death] = (a[e.death] ?? 0) + 1; return a; }, {} as Record<string, number>), runs: es,
    };
  });
  for (const r of report) {
    console.log(`${r.scenario.padEnd(10)} ${r.policy.padEnd(14)} return ${f(r.return)}  surv ${f(r.survivalS, 0)}  death ${(r.deathRate.mean * 100).toFixed(0)}%  maxLen ${f(r.maxLength, 0)}  kills ${f(r.kills, 2)}  ${r.msPerStep.toFixed(1)} ms/step ${JSON.stringify(r.deaths)}`);
  }
  const out = arg('out');
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ seeds: [seed, seed + n - 1], seconds: steps / 10, rules: rules ?? 'rules-v1', params: params ?? DEFAULT_APEX, results: report }, null, 1));
  }
}

/** Separable CMA-ES over log-parameters. Every generation uses fresh training seeds shared by all candidates. */
async function tune(pool: Pool): Promise<void> {
  const gens = Number(arg('gens', '20')), lambda = Number(arg('pop', '12')), n = Number(arg('episodes', '12')), out = arg('out', 'apex-params.json')!;
  const scen = arg('scenarios', 'D-mixed,mpc-heavy,elite')!.split(','), seed0 = Number(arg('seed', '100000')), rules = arg('rules');
  const start = { ...DEFAULT_APEX, ...(arg('params') ? JSON.parse(readFileSync(arg('params')!, 'utf8')) : {}) } as ApexParams;
  const keys = Object.keys(DEFAULT_APEX) as (keyof ApexParams)[], D = keys.length, rng = new Rng(Number(arg('rng', '7')));
  let mean = keys.map((k) => Math.log(start[k])), sigma = Number(arg('sigma', '0.35'));
  const C = new Array(D).fill(1), ps = new Array(D).fill(0), pc = new Array(D).fill(0);
  const mu = lambda >> 1, raw = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1)), sum = raw.reduce((a, b) => a + b, 0), W = raw.map((x) => x / sum);
  const mueff = 1 / W.reduce((a, b) => a + b * b, 0), cs = (mueff + 2) / (D + mueff + 5), ds = 1 + cs, cc = 4 / (D + 4);
  const c1 = (2 / ((D + 1.3) ** 2 + mueff)) * ((D + 2) / 3), cmu = Math.min(1 - c1, ((2 * (mueff - 2 + 1 / mueff)) / ((D + 2) ** 2 + mueff)) * ((D + 2) / 3)), chi = Math.sqrt(D) * (1 - 1 / (4 * D) + 1 / (21 * D * D));
  const toParams = (x: number[]) => {
    const p = Object.fromEntries(keys.map((k, i) => [k, Math.exp(x[i])])) as unknown as ApexParams;
    p.contested = Math.min(1, p.contested); p.hostile = Math.min(0.9, p.hostile);
    return p;
  };
  for (let g = 0; g < gens; g++) {
    const xs = Array.from({ length: lambda }, () => mean.map((m, i) => m + sigma * Math.sqrt(C[i]) * rng.normal()));
    const jobs: Job[] = [];
    // Candidate `lambda` is the current mean, run on the same seeds as a progress reference (not selected on).
    [...xs, mean].forEach((x, key) => { for (let e = 0; e < n; e++) jobs.push({ key, policy: 'apex', params: toParams(x), scenario: scen[e % scen.length], seed: seed0 + g * 1000 + e, steps: 1200, rules }); });
    const res = await pool.run(jobs);
    // Fitness: mean of sqrt-compressed returns, so one lucky feast does not outweigh consistent play.
    const fit = [...xs, mean].map((_, k) => { const r = res.filter((d) => d.key === k); return r.reduce((a, d) => a + Math.sqrt(Math.max(0, d.info.r + 1.5)), 0) / r.length; });
    const mr = res.filter((d) => d.key === lambda), order = xs.map((_, i) => i).sort((a, b) => fit[b] - fit[a]);
    const old = mean;
    mean = mean.map((_, i) => W.reduce((a, w, j) => a + w * xs[order[j]][i], 0));
    for (let i = 0; i < D; i++) {
      const y = (mean[i] - old[i]) / sigma;
      ps[i] = (1 - cs) * ps[i] + (Math.sqrt(cs * (2 - cs) * mueff) * y) / Math.sqrt(C[i]);
      pc[i] = (1 - cc) * pc[i] + Math.sqrt(cc * (2 - cc) * mueff) * y;
      C[i] = (1 - c1 - cmu) * C[i] + c1 * pc[i] ** 2 + cmu * W.reduce((a, w, j) => a + w * ((xs[order[j]][i] - old[i]) / sigma) ** 2, 0);
    }
    sigma *= Math.exp((cs / ds) * (Math.sqrt(ps.reduce((a, b) => a + b * b, 0)) / chi - 1));
    console.log(`gen ${g} mean-fit ${fit[lambda].toFixed(3)} return ${(mr.reduce((a, d) => a + d.info.r, 0) / mr.length).toFixed(1)} death ${(mr.filter((d) => d.info.death).length / mr.length).toFixed(2)} best ${fit[order[0]].toFixed(3)} sigma ${sigma.toFixed(3)}`);
    writeFileSync(out, JSON.stringify(toParams(mean), null, 1));
  }
  console.log(JSON.stringify(toParams(mean)));
}

if (isMainThread) {
  const pool = new Pool(Number(arg('workers', String(availableParallelism()))));
  await (process.argv[2] === 'tune' ? tune(pool) : evaluate(pool));
  pool.close();
} else {
  const models = loadModelDir((workerData as { models: string }).models);
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(runJob(j, models)));
}
