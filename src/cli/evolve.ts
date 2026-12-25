// Self-improvement league: three specialised Apex planners evolve against each other in extreme environments.
//   node dist-node/evolve.mjs evolve --minutes 60 --out rl/runs/league.json      keeps going from --out if it exists
//   node dist-node/evolve.mjs gradient --minutes 60 --out rl/runs/league.json    same league, all weights at once
//   node dist-node/evolve.mjs eval --league rl/runs/league.json --episodes 24 --seed 7000000 --out report.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { LearnerEnv, type EpisodeInfo } from '../../rl/bridge/envs';
import { ApexPolicy } from '../ai/apex';
import { DEFAULT_APEX, DEFAULT_BUDGET, type ApexParams } from '../ai/apex/planner';
import { createPolicy } from '../ai/registry';
import { Rng } from '../sim/rng';
import { meanCI, wilson } from '../sim/stats';
import { FITNESS, GAUNTLET, ROLES, SEED_ROLES, TRAINING, gauntletConfig, type Genome, type League, type Role } from './gauntlet';
import { loadModelDir } from './models';

interface Job { key: number; env: string; seed: number; steps: number; league: League; params?: Genome; policy?: string }
interface Done { key: number; env: string; seed: number; info: EpisodeInfo }
interface Step { role: Role; gen: number; accepted: boolean; gain: number; lo: number; games: number; params?: Genome }
interface State { seed: number; gen: number; league: League; past: League[]; sigma: Record<Role, number>; log: Step[]; tried?: string[] }

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

class Pool {
  private workers = Array.from({ length: Number(arg('workers', String(availableParallelism()))) }, () => new Worker(new URL(import.meta.url), { workerData: { models: arg('models', 'public/models') } }));
  run(jobs: Job[]): Promise<Done[]> {
    return new Promise((resolve, reject) => {
      const out: Done[] = [];
      let next = 0;
      for (const w of this.workers) {
        w.removeAllListeners();
        w.on('error', reject);
        w.on('message', (d: Done) => {
          out.push(d);
          if (next < jobs.length) w.postMessage(jobs[next++]);
          else if (out.length === jobs.length) resolve(out);
        });
        if (next < jobs.length) w.postMessage(jobs[next++]);
      }
    });
  }
  close(): void { for (const w of this.workers) void w.terminate(); }
}

const KEYS = Object.keys(DEFAULT_APEX) as (keyof ApexParams)[];
/** Weights that start at zero need an absolute scale before a multiplicative mutation can move them. */
const WAKE: Partial<ApexParams> = { bounty: 60, wHunt: 20, wFar: 0.05, lead: 10, spaceGrow: 0.3, wTrap: 0.4, wDuel: 0.5 };

/** Search widths a mutation may pick. */
const BUDGETS = [{ beam: 36, leaves: 14 }, { beam: 48, leaves: 48 }, { beam: 60, leaves: 24 }];

/** Keeps weights inside the range where the planner's formulas make sense. */
function clamp(q: Genome): Genome {
  q.contested = Math.min(1, q.contested); q.hostile = Math.min(0.9, q.hostile); q.margin = Math.min(40, q.margin);
  q.fieldLen = Math.max(20, q.fieldLen); q.farLen = Math.max(40, q.farLen); q.foodTau = Math.max(0.3, q.foodTau); q.riskTau = Math.max(0.2, q.riskTau);
  return q;
}

/** Changes a few weights by a random factor; now and then switches a term on or off, or crosses in another champion. */
function mutate(p: Genome, sigma: number, rng: Rng, others: Genome[]): Genome {
  const q = { ...p };
  if (others.length && rng.next() < 0.2) { const o = others[Math.floor(rng.next() * others.length)]; for (const k of KEYS) if (rng.next() < 0.3) q[k] = o[k]; }
  for (const k of KEYS) {
    if (rng.next() > 0.35) continue;
    if (q[k] === 0) { if (rng.next() < 0.4) q[k] = WAKE[k] ?? 0; } else if (k in WAKE && rng.next() < 0.08) q[k] = 0;
    else q[k] *= Math.exp(sigma * rng.normal());
  }
  if (rng.next() < 0.2) q.budget = { ...DEFAULT_BUDGET, ...BUDGETS[Math.floor(rng.next() * BUDGETS.length)] };
  return clamp(q);
}

/** Paired gain of candidate `a` over `b` on the same environments and seeds. */
function paired(res: Done[], role: Role, a: number, b: number) {
  const f = FITNESS[role], base = new Map(res.filter((r) => r.key === b).map((r) => [`${r.env}/${r.seed}`, f(r.info)]));
  return meanCI(res.filter((r) => r.key === a).map((r) => f(r.info) - base.get(`${r.env}/${r.seed}`)!));
}

async function evolve(pool: Pool): Promise<void> {
  const out = arg('out', 'league.json')!, until = Date.now() + Number(arg('minutes', '30')) * 60e3;
  const st: State = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) as State
    : { seed: Number(arg('seed', '3000000')), gen: 0, league: { ...SEED_ROLES }, past: [], sigma: { survivor: 0.35, scorer: 0.35, hunter: 0.35 }, log: [] };
  const pop = Number(arg('pop', '10')), roles = (arg('roles') ?? ROLES.join(',')).split(',') as Role[];
  while (Date.now() < until) {
    const rng = Rng.derive(st.seed, 1000 + st.gen), role = roles[st.gen % roles.length], { envs, seconds } = TRAINING[role], steps = seconds * 10, champ = st.league[role];
    // Opponents: usually the current champions, sometimes an earlier league so that old weaknesses stay covered.
    const rivals = st.past.length && rng.next() < 0.3 ? st.past[Math.floor(rng.next() * st.past.length)] : st.league;
    let seed = st.seed + st.gen * 1000, games = 0;
    // Ideas from outside (partial genomes per role) join the first generation that sees them.
    const file = arg('suggest'), ideas = file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<Record<Role, Partial<Genome>[]>>)[role] ?? [] : [];
    const fresh = ideas.filter((x) => !(st.tried ??= []).includes(role + JSON.stringify(x))).slice(0, pop);
    st.tried?.push(...fresh.map((x) => role + JSON.stringify(x)));
    const cands = [champ, ...fresh.map((x) => ({ ...champ, ...x })), ...Array.from({ length: pop - fresh.length }, () => mutate(champ, st.sigma[role], rng, ROLES.filter((r) => r !== role).map((r) => st.league[r])))];
    const play = async (keys: number[], perEnv: number) => {
      const jobs: Job[] = [];
      for (let e = 0; e < perEnv; e++, seed++) for (const env of envs) for (const key of keys) jobs.push({ key, env, seed, steps, league: rivals, params: cands[key] });
      games += jobs.length;
      return pool.run(jobs);
    };
    // Successive halving, then a confirmation on seeds that played no part in the choice.
    let alive = cands.map((_, i) => i), res: Done[] = [];
    for (const [keep, perEnv] of [[4, 1], [1, 2]]) {
      res = res.concat(await play(alive, perEnv));
      alive = [0, ...alive.filter((k) => k > 0).sort((a, b) => paired(res, role, b, 0).mean - paired(res, role, a, 0).mean).slice(0, keep)];
    }
    let g = paired(res, role, alive[1], 0), ok = false;
    if (g.mean > 0) {
      // Up to three batches; stops early once the answer is clear. The wider interval pays for looking more than once.
      res = [];
      for (let k = 0; k < 3; k++) {
        res = res.concat(await play(alive, role === 'hunter' ? 8 : 5));
        g = paired(res, role, alive[1], 0);
        const half = ((g.hi - g.lo) / 2) * 1.2;
        ok = g.mean - half > 0;
        if (ok || g.mean + half * 0.5 < 0.5 * half) break;
      }
    }
    if (ok) { st.past.push(structuredClone(st.league)); st.league[role] = cands[alive[1]]; }
    st.sigma[role] = Math.min(0.6, Math.max(0.12, st.sigma[role] * (ok ? 1.2 : 0.95)));
    st.log.push({ role, gen: st.gen, accepted: ok, gain: g.mean, lo: g.lo, games, params: ok ? st.league[role] : undefined });
    st.gen++;
    writeFileSync(out, JSON.stringify(st, null, 1));
    console.log(`gen ${st.gen - 1} ${role.padEnd(8)} ${ok ? 'ACCEPT' : 'keep  '} gain ${g.mean.toFixed(3)} [${g.lo.toFixed(3)}, ${g.hi.toFixed(3)}] n=${g.n} games ${games}`);
  }
}

/** Moves every weight at once: by a factor, or by a multiple of WAKE for terms that are switched off. */
function shift(p: Genome, d: number[]): Genome {
  const q = { ...p };
  KEYS.forEach((k, i) => { q[k] = p[k] === 0 ? Math.max(0, (WAKE[k] ?? 0) * d[i]) : p[k] * Math.exp(d[i]); });
  return clamp(q);
}

/**
 * Estimates which way each weight should move from all games together: mirrored pairs (+d, -d) on the same seed and
 * environment, then a step along the estimate. Two step lengths are screened; the better one is confirmed on fresh seeds.
 */
async function gradient(pool: Pool): Promise<void> {
  const out = arg('out', 'league.json')!, until = Date.now() + Number(arg('minutes', '30')) * 60e3, pairs = Number(arg('pairs', '400')), sigma = Number(arg('sigma', '0.3'));
  const st = JSON.parse(readFileSync(out, 'utf8')) as State, order = arg('roles', 'hunter,survivor,scorer')!.split(',') as Role[];
  for (let turn = 0; Date.now() < until; turn++) {
    const role = order[turn % order.length], champ = st.league[role], { envs, seconds } = TRAINING[role], steps = seconds * 10, f = FITNESS[role];
    const rng = Rng.derive(st.seed, 1000 + st.gen), league = st.league;
    let seed = st.seed + st.gen * 1000, games = 0;
    const run = (jobs: Job[]) => { games += jobs.length; return pool.run(jobs); };
    const eps = Array.from({ length: pairs }, () => KEYS.map(() => rng.normal()));
    const jobs = eps.flatMap((e, i) => [1, -1].map((s, j): Job => ({ key: 2 * i + j, env: envs[i % envs.length], seed: seed + i, steps, league, params: shift(champ, e.map((x) => x * s * sigma)) })));
    seed += pairs;
    const val = new Map((await run(jobs)).map((d) => [d.key, f(d.info)]));
    const diff = eps.map((_, i) => val.get(2 * i)! - val.get(2 * i + 1)!);
    const z = KEYS.map((_, k) => { const c = meanCI(diff.map((d, i) => d * eps[i][k])); return c.mean / Math.max(1e-9, (c.hi - c.lo) / 3.92); });
    // Weak evidence stays put; the rest moves in proportion to its evidence.
    const dir = z.map((v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.7)), norm = Math.hypot(...dir) || 1;
    console.log(`  ${role} evidence: ${KEYS.map((k, i) => [k, z[i]] as const).filter(([, v]) => Math.abs(v) > 1.5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    const cands = [champ, ...[0.7, 1.5].map((len) => shift(champ, dir.map((v) => (v / norm) * len)))];
    const play = (keys: number[], perEnv: number) => {
      const js: Job[] = [];
      for (let e = 0; e < perEnv; e++, seed++) for (const env of envs) for (const key of keys) js.push({ key, env, seed, steps, league, params: cands[key] });
      return run(js);
    };
    const screen = await play([0, 1, 2], 8), best = paired(screen, role, 2, 0).mean > paired(screen, role, 1, 0).mean ? 2 : 1;
    let g = paired(screen, role, best, 0), ok = false;
    if (g.mean > 0) {
      let res: Done[] = [];
      for (let k = 0; k < 3; k++) {
        res = res.concat(await play([0, best], 14));
        g = paired(res, role, best, 0);
        const half = ((g.hi - g.lo) / 2) * 1.2;
        ok = g.mean - half > 0;
        if (ok || g.mean < 0.25 * half) break;
      }
    }
    if (ok) { st.past.push(structuredClone(st.league)); st.league[role] = cands[best]; }
    st.log.push({ role, gen: st.gen, accepted: ok, gain: g.mean, lo: g.lo, games, params: ok ? st.league[role] : undefined });
    st.gen++;
    writeFileSync(out, JSON.stringify(st, null, 1));
    console.log(`gen ${st.gen - 1} ${role.padEnd(8)} ${ok ? 'ACCEPT' : 'keep  '} gain ${g.mean.toFixed(3)} [${g.lo.toFixed(3)}, ${g.hi.toFixed(3)}] n=${g.n} games ${games} (gradient, step ${best})`);
  }
}

async function evaluate(pool: Pool): Promise<void> {
  const file = arg('league'), n = Number(arg('episodes', '16')), seed = Number(arg('seed', '7000000')), steps = Math.round(Number(arg('seconds', '120')) * 10);
  const base = file ? (JSON.parse(readFileSync(file, 'utf8')) as State).league : { ...SEED_ROLES }, league = Object.fromEntries(ROLES.map((r) => [r, { ...DEFAULT_APEX, ...base[r] }])) as League, envs = (arg('envs') ?? Object.keys(GAUNTLET).join(',')).split(',');
  const tries = arg('params') ? JSON.parse(readFileSync(arg('params')!, 'utf8')) as Record<string, Partial<Genome>> : {};
  // Names: a variant of --params (changes to the hunter seed), a role of the league, `seed-<role>` (before evolution), or any registered policy.
  const who = arg('policies', 'apex,survivor,scorer,hunter,mpc')!.split(',');
  const spec = (p: string) => p in tries ? { params: { ...SEED_ROLES.hunter, ...tries[p] } } : p in league ? { params: league[p as Role] } : p.startsWith('seed-') ? { params: SEED_ROLES[p.slice(5) as Role] } : { policy: p };
  const jobs: Job[] = [];
  who.forEach((p, key) => { for (const env of envs) for (let i = 0; i < n; i++) jobs.push({ key, env, seed: seed + i, steps, league, ...spec(p) }); });
  jobs.sort((a, b) => a.seed - b.seed);
  const t0 = Date.now(), res = await pool.run(jobs), rows: object[] = [];
  for (const env of envs) who.forEach((p, key) => {
    const es = res.filter((r) => r.key === key && r.env === env).sort((a, b) => a.seed - b.seed).map((r) => r.info);
    const row = { env, policy: p, survivalS: meanCI(es.map((e) => e.survivalS), 0), deathRate: wilson(es.filter((e) => e.death).length, n), maxLength: meanCI(es.map((e) => e.maxLength), 0), kills: meanCI(es.map((e) => e.kills), 0), runs: es };
    rows.push(row);
    console.log(`${env.padEnd(8)} ${p.padEnd(14)} surv ${row.survivalS.mean.toFixed(0).padStart(4)}  death ${(row.deathRate.mean * 100).toFixed(0).padStart(3)}%  len ${row.maxLength.mean.toFixed(0).padStart(5)} ±${(row.maxLength.hi - row.maxLength.mean).toFixed(0)}  kills ${row.kills.mean.toFixed(2)} ±${(row.kills.hi - row.kills.mean).toFixed(2)}`);
  });
  if (who.length > 1) for (const role of ROLES) for (let k = 1; k < who.length; k++) { const g = paired(res, role, k, 0); console.log(`${role} fitness, ${who[k]} − ${who[0]}: ${g.mean.toFixed(3)} [${g.lo.toFixed(3)}, ${g.hi.toFixed(3)}]`); }
  console.log(`${jobs.length} games in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (arg('out')) writeFileSync(arg('out')!, JSON.stringify({ seeds: [seed, seed + n - 1], seconds: steps / 10, league, rows }, null, 1));
}

/** Publishes the lineage and an evaluation report for the web page (public/data/evolution.json). */
function publish(): void {
  const st = JSON.parse(readFileSync(arg('league')!, 'utf8')) as State, ev = JSON.parse(readFileSync(arg('report')!, 'utf8')) as { seeds: number[]; seconds: number; rows: Record<string, unknown>[] };
  const round = (_k: string, v: unknown) => (typeof v === 'number' ? Number(v.toFixed(4)) : v);
  writeFileSync(arg('out', 'public/data/evolution.json')!, JSON.stringify({ seeds: ev.seeds, seconds: ev.seconds, log: st.log.map(({ params: _p, ...s }) => s), rows: ev.rows.map(({ runs: _r, ...r }) => r) }, round));
}

if (isMainThread && process.argv[2] === 'export') publish();
else if (isMainThread) {
  const pool = new Pool();
  await (process.argv[2] === 'evolve' ? evolve(pool) : process.argv[2] === 'gradient' ? gradient(pool) : evaluate(pool));
  pool.close();
} else {
  const models = loadModelDir((workerData as { models: string }).models);
  parentPort!.on('message', (j: Job) => {
    const env = new LearnerEnv(gauntletConfig(j.env, j.league, j.steps), models);
    env.setLearner(j.params ? new ApexPolicy(j.params, 'apex', j.params.budget) : createPolicy(j.policy!, models));
    env.reset(j.seed);
    for (;;) { const r = env.step(8); if (r.info) { parentPort!.postMessage({ key: j.key, env: j.env, seed: j.seed, info: r.info } satisfies Done); return; } }
  });
}
