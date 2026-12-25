import { mkdirSync, writeFileSync } from 'node:fs';
import { Match } from '../sim/match';
import { defaultArena, toMatchConfig } from '../ui/settings';
import { environment } from '../ui/environments';
import type { Clip } from '../ui/clip';

/**
 * Records the matches that play on the home page. Every clip is a real match: the full action log of all
 * snakes, replayed by the same engine in the browser. The seed and the 40 s window are picked for a good show.
 * Usage: node dist-node/clips.mjs [out dir] [seeds]
 */
const out = process.argv[2] ?? 'public/clips', seeds = Number(process.argv[3] ?? 6), WINDOW = 40, TOTAL = 110;
const JOBS = [
  { id: 'score', env: 'mixed', policy: 'apex', worth: (a: Row, b: Row) => a.length + b.length + 250 * (b.kills - a.kills) },
  { id: 'hunt', env: 'swarm', policy: 'apex-hunter', worth: (a: Row, b: Row) => 10 * (b.kills - a.kills) + b.length / 1000 },
  { id: 'survive', env: 'cage', policy: 'apex-survivor', worth: (a: Row, _: Row) => a.length },
];
interface Row { alive: boolean; length: number; kills: number; deaths: number }

mkdirSync(out, { recursive: true });
for (const j of JOBS.filter((x) => !process.argv[4] || x.id === process.argv[4])) {
  let best: { clip: Clip; v: number } | undefined;
  for (let k = 0; k < seeds; k++) {
    const e = environment(j.env)!, base = defaultArena('watch');
    const bots = { ...(e.id === 'mixed' ? base.bots : e.bots), [j.policy]: 1 };
    const config = toMatchConfig('watch', { ...base, env: e.id, bots, foodTarget: e.foodTarget, seed: 300 + k });
    const m = new Match(config), focus = config.agents.findIndex((a) => a.policy === j.policy);
    const log = config.agents.map(() => '');
    // Logged inside the policy call: the last action of a dying snake still shapes how it ends.
    m.agents.forEach((a, i) => { const p = a.policy!, f = p.decide.bind(p); p.decide = (c) => { const d = f(c); log[i] += d.action.toString(36); return d; }; });
    const rows: Row[] = [];
    for (let t = 0; t < TOTAL * 30; t++) {
      if (t % 30 === 0) rows.push({ alive: m.world.snakes[focus].alive, length: m.world.snakes[focus].length, kills: m.agents[focus].record.kills, deaths: m.agents[focus].record.deaths });
      m.step();
      if (t % m.decisionInterval === 0) log.forEach((l, i) => { if (l.length <= t / m.decisionInterval) log[i] += '.'; });
    }
    for (let s = 15; s + WINDOW < TOTAL; s++) {
      const a = rows[s], b = rows[s + WINDOW];
      if (!a.alive || !b.alive || a.deaths !== b.deaths) continue;
      const v = j.worth(a, b);
      if (!best || v > best.v) best = { v, clip: { env: j.env, focus, from: s * 30, to: (s + WINDOW) * 30, config, log: log.map((l) => l.slice(0, (s + WINDOW) * 10)), end: { length: Math.round(b.length), kills: b.kills } } };
    }
  }
  if (!best) throw new Error(`no clip for ${j.id}`);
  writeFileSync(`${out}/${j.id}.json`, JSON.stringify(best.clip));
  console.log(j.id, 'seed', best.clip.config.seed, 'from', best.clip.from / 30, best.clip.end);
}
