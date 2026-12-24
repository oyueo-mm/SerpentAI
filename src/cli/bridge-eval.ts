// Closed-loop evaluation of the page adapter (src/bridge) under the slither-like rules: Apex sees only the page fields
// and steers by pointer direction, with a control latency. Usage: node dist-node/bridge-eval.mjs [--episodes 12] [--latency 0.1] [--seed 960000] [--out f.json]
import { writeFileSync } from 'node:fs';
import { mockPage } from '../bridge/mockPage';
import { SlitherPilot } from '../bridge/slither';
import { Match } from '../sim/match';
import { RULE_PROFILES } from '../sim/profiles';
import { meanCI, wilson } from '../sim/stats';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const N = Number(arg('episodes', '12')), latency = Number(arg('latency', '0.1')), seed = Number(arg('seed', '960000')), seconds = Number(arg('seconds', '120'));
const OPP = ['greedy', 'greedy', 'survival', 'survival', 'aggressive', 'aggressive', 'potential', 'hybrid', 'hybrid', 'mpc-lite', 'mpc'];
const rows = [];
for (let e = 0; e < N; e++) {
  const m = new Match({ seed: seed + e, agents: ['human', ...OPP].map((policy) => ({ policy })), rules: RULE_PROFILES['slither-like'], respawn: true, respawnExclude: [0] });
  const me = m.world.snakes[0], pilot = new SlitherPilot(latency), lag = Math.round(latency * 30);
  const queue: { at: number; heading: number; boost: boolean }[] = [];
  let t = 0;
  for (; t < seconds * 30 && me.alive; t++) {
    // The user script decides every 50 ms; 2 ticks = 67 ms is the closest slower rate here.
    if (t % 2 === 0) { const c = pilot.decide(mockPage(m.world, 0)); if (c) queue.push({ at: t + lag, heading: c.heading, boost: c.boost }); }
    while (queue.length && queue[0].at <= t) { const c = queue.shift()!; m.humanControl = { targetHeading: c.heading, boost: c.boost }; }
    m.step();
  }
  rows.push({ seed: seed + e, survivalS: t / 30, died: !me.alive, cause: me.deathCause, maxLength: m.agents[0].record.maxLength, kills: m.agents[0].record.kills });
}
const out = { latency, episodes: N, seconds, survivalS: meanCI(rows.map((r) => r.survivalS), 0), deathRate: wilson(rows.filter((r) => r.died).length, N), maxLength: meanCI(rows.map((r) => r.maxLength), 0), kills: meanCI(rows.map((r) => r.kills), 0), rows };
console.log(`latency ${latency * 1000} ms: survival ${out.survivalS.mean.toFixed(1)} s, death ${(out.deathRate.mean * 100).toFixed(0)}% [${(out.deathRate.lo * 100).toFixed(0)}, ${(out.deathRate.hi * 100).toFixed(0)}], max length ${out.maxLength.mean.toFixed(0)}, kills ${out.kills.mean.toFixed(2)}`);
if (arg('out', '')) writeFileSync(arg('out', ''), JSON.stringify(out, null, 1));
