// Headless evaluation of Apex in SLITHER.VS. Built and run by scripts/external-eval.mjs, which resolves `external-game`
// to a local clone of the (unmodified) game.
//   node scripts/external-eval.mjs <clone> [--games 24] [--bots 20] [--seconds 300] [--seed 1] [--out result.json]
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
// @ts-expect-error resolved at build time
import { GameEngine } from 'external-game';
import { DEFAULT_APEX, type ApexParams } from '../ai/apex/planner';
import { SlitherVsPilot, type GameSnake, type GameState } from '../external/slitherVs';
import { Rng } from '../sim/rng';
import { meanCI, wilson } from '../sim/stats';

interface Job { seed: number; bots: number; seconds: number; who: 'apex' | 'own-bot'; params?: Partial<ApexParams>; view?: number }
interface Result extends Job { survivalS: number; died: boolean; cause: string | null; length: number; peak: number; kills: number; rankAt: number; planMs: number;
  /** Age (s) of the snake whose body killed us: the game spawns bots anywhere, also on top of the player. */
  killerAgeS: number | null; doomedS: number; radius: number; killerHeadDist: number | null }
type Engine = GameState & { initGame(b: number, d: string): void; update(dt: number): void; killSnake(s: GameSnake): void; updatePlayerInput(s: GameSnake): void; updateBotAI(s: GameSnake, dt: number): void };

function play(j: Job): Result {
  const rng = new Rng(j.seed);
  Math.random = () => rng.next();
  const noop = () => {}, g = globalThis as unknown as Record<string, unknown>;
  g.window = { addEventListener: noop, innerWidth: 1440, innerHeight: 900 };
  const canvas = { getContext: () => ({}), addEventListener: noop, width: 1440, height: 900 };
  const e = new GameEngine(canvas, noop, noop) as Engine, dt = 1 / 60;
  e.initGame(j.bots, 'hard');
  const me = e.player!, pilot = new SlitherVsPilot({ ...DEFAULT_APEX, ...j.params }, j.view);
  let kills = 0, cause: string | null = null, t = 0, killerAgeS: number | null = null, killerHeadDist: number | null = null;
  const born = new Map<string, number>();
  const near = (o: GameSnake, s: GameSnake) => Math.min(Math.hypot(o.head.x - s.head.x, o.head.y - s.head.y), ...o.path.map((p) => Math.hypot(p.x - s.head.x, p.y - s.head.y)));
  // Observes deaths; the game itself does not report who killed whom.
  const kill = e.killSnake.bind(e);
  e.killSnake = (s) => {
    if (!s.dead) {
      const wall = Math.min(s.head.x, s.head.y, 3000 - s.head.x, 3000 - s.head.y) <= s.radius;
      if (s === me) {
        cause = wall ? 'wall' : 'body';
        const k = e.snakes.filter((o) => o !== me && !o.dead).sort((a, b) => near(a, me) - near(b, me))[0];
        if (!wall && k) { killerAgeS = t - (born.get(k.id) ?? t); killerHeadDist = Math.hypot(k.head.x - me.head.x, k.head.y - me.head.y); }
      }
      else if (!wall) {
        const d = near(me, s);
        if (d < s.radius && !e.snakes.some((o) => o !== s && o !== me && !o.dead && near(o, s) < d)) kills++;
      }
    }
    kill(s);
  };
  // The player's input is the only thing we provide; the game's own bot is put in the same seat as the baseline.
  e.updatePlayerInput = (s) => {
    if (j.who === 'own-bot') { e.updateBotAI(s, dt); return; }
    const c = pilot.frame(e, dt);
    s.targetAngle = c.angle;
    s.boosting = c.boost && s.boostEnergy > 0;
  };
  let peak = 0;
  for (; t < j.seconds && !me.dead; t += dt) { for (const o of e.snakes) if (!born.has(o.id)) born.set(o.id, t); e.update(dt); peak = Math.max(peak, me.length); }
  const rankAt = 1 + e.snakes.filter((o) => !o.dead && o !== me && o.length > me.length).length;
  return { ...j, survivalS: Math.min(t, j.seconds), died: me.dead, cause, length: me.length, peak, kills, rankAt, planMs: pilot.planMs / Math.max(1, pilot.plans), killerAgeS, killerHeadDist, doomedS: pilot.doomed / 10, radius: me.radius };
}

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };

if (isMainThread) {
  const games = Number(arg('games', '24')), bots = Number(arg('bots', '20')), seconds = Number(arg('seconds', '300')), seed = Number(arg('seed', '1'));
  const players = arg('who', 'apex,own-bot').split(',') as Job['who'][], params = JSON.parse(arg('params', '{}')) as Partial<ApexParams>, view = Number(arg('view', '480'));
  const jobs: Job[] = [];
  for (let i = 0; i < games; i++) for (const who of players) jobs.push({ seed: seed + i, bots, seconds, who, params, view });
  const out: Result[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise<void>((ok, bad) => {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { void w.terminate(); ok(); } };
    w.on('error', bad); w.on('message', (r: Result) => { out.push(r); feed(); });
    feed();
  })));
  const f = (x: { mean: number; lo: number; hi: number }) => `${x.mean.toFixed(1)} [${x.lo.toFixed(1)}, ${x.hi.toFixed(1)}]`;
  const summary = players.map((who) => {
    const r = out.filter((x) => x.who === who).sort((a, b) => a.seed - b.seed);
    const s = { who, games: r.length, survivalS: meanCI(r.map((x) => x.survivalS), 0), deathRate: wilson(r.filter((x) => x.died).length, r.length), peakLength: meanCI(r.map((x) => x.peak), 0),
      kills: meanCI(r.map((x) => x.kills), 0), firstAtEnd: r.filter((x) => !x.died && x.rankAt === 1).length, causes: { wall: r.filter((x) => x.cause === 'wall').length, body: r.filter((x) => x.cause === 'body').length, spawnedOnUs: r.filter((x) => x.killerAgeS !== null && x.killerAgeS < 1).length }, planMs: r.reduce((a, x) => a + x.planMs, 0) / r.length };
    console.log(`${who.padEnd(8)} survival ${f(s.survivalS)} s  deaths ${(s.deathRate.mean * 100).toFixed(0)}%  peak length ${f(s.peakLength)}  kills ${f(s.kills)}  #1 at end ${s.firstAtEnd}/${r.length}  ${JSON.stringify(s.causes)} plan ${s.planMs.toFixed(1)} ms`);
    return s;
  });
  if (arg('out', '')) writeFileSync(arg('out', ''), JSON.stringify({ game: 'adylevy/slither-vs-bots', bots, seconds, seeds: [seed, seed + games - 1], params, view, summary, runs: out }, null, 1));
} else {
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(play(j)));
}
