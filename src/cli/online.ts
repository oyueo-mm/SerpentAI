// Sends Apex into a running Cobrinha server as ordinary network players, each in its own room with the server's bots.
//   PORT=8080 node <clone>/server.js &   node dist-node/online.mjs --url ws://127.0.0.1:8080/ws --rooms 8 --seconds 300
// Offline, faster than real time and with seeded randomness, on the same server code and messages:
//   node dist-node/online.mjs --headless <clone> --rooms 16 --seconds 200 --seed 1
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { resolve as absolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { ApexParams } from '../ai/apex/planner';
import { COBRINHA_APEX, CobrinhaPilot, DEFAULT_VIEW, type NetState } from '../external/cobrinha';
import { meanCI } from '../sim/stats';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'ws://127.0.0.1:8080/ws'), rooms = Number(arg('rooms', '8')), seconds = Number(arg('seconds', '300')), out = arg('out', ''), view = Number(arg('view', String(DEFAULT_VIEW)));
const params = { ...COBRINHA_APEX, ...(arg('params', '') ? JSON.parse(readFileSync(arg('params', ''), 'utf8')) : {}) } as ApexParams;
const headless = arg('headless', ''), seed = Number(arg('seed', '1'));
if (!headless && !/^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(url)) throw new Error('only servers on this machine: do not send bots into other people’s games');

interface Life { survivalS: number; peak: number; ended: boolean; cause: string | null }
interface RoomResult { lives: Life[]; bots: Life[]; kills: number; leadFrac: number; finalMass: number; finalRank: number; lateFrac: number; planMs: number }

/** One client: feed it every server message; it answers through `send` and calls `done` after the last tick. */
function client(send: (m: object) => void, done: (r: RoomResult) => void): (raw: string) => void {
  const pilot = new CobrinhaPilot(params, view);
  let id = '', ticks = 0, lead = 0, late = 0, lastAt = 0, boost = false, finalMass = 0, finalRank = 0, born = 0;
  const lives: Life[] = [], bots: Life[] = [], alive = new Map<string, { t: number; peak: number }>();
  let prev: NetState | null = null, kills = 0;
  return (raw) => {
    const m = JSON.parse(raw);
    if (m.type === 'welcome') { id = m.id; born = ticks; return; }
    if (m.type === 'died') {
      const peak = alive.get(id)?.peak ?? m.mass;
      lives.push({ survivalS: (ticks - born) / 20, peak: Math.max(peak, m.mass), ended: true, cause: m.cause });
      alive.delete(id);
      send({ type: 'respawn' });
      return;
    }
    if (m.type !== 'state') return;
    const st = m as NetState, now = performance.now();
    if (lastAt && now - lastAt > 75) late++;
    lastAt = now; ticks++;
    const here = new Set(st.players.map((p) => p.id));
    for (const [k, v] of alive) if (!here.has(k) && k !== id) {
      bots.push({ survivalS: (ticks - v.t) / 20, peak: v.peak, ended: true, cause: null }); alive.delete(k);
      // Credit: the vanished head was within collision range of our body in the previous state.
      const dead = prev?.players.find((p) => p.id === k), us = prev?.players.find((p) => p.id === id);
      if (dead && us && us.snake.some(([x, y]) => Math.hypot(x - dead.x, y - dead.y) < 0.82 * (us.radius + dead.radius) + 14)) kills++;
    }
    for (const p of st.players) { const v = alive.get(p.id); if (v) v.peak = Math.max(v.peak, p.mass); else alive.set(p.id, { t: ticks, peak: p.mass }); }
    const me = st.players.find((p) => p.id === id);
    if (me) {
      finalMass = me.mass; finalRank = 1 + st.players.filter((p) => p.mass > me.mass).length;
      if (finalRank === 1) lead++;
      const c = pilot.command(st, id)!;
      send({ type: 'angle', angle: c.angle });
      if (c.boost !== boost) { boost = c.boost; send({ type: 'boost', on: boost }); }
    } else boost = false;
    prev = st;
    if (ticks >= seconds * 20) {
      for (const [k, v] of alive) (k === id ? lives : bots).push({ survivalS: (ticks - (k === id ? born : v.t)) / 20, peak: v.peak, ended: false, cause: null });
      done({ lives, bots, kills, leadFrac: lead / ticks, finalMass, finalRank, lateFrac: late / ticks, planMs: pilot.planMs / Math.max(1, pilot.plans) });
    }
  };
}

function playOnline(): Promise<RoomResult> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${url}?name=Apex`);
    const onMessage = client((m) => ws.send(JSON.stringify(m)), (r) => { ws.onmessage = null; ws.close(); resolve(r); });
    ws.onerror = () => reject(new Error(`cannot connect to ${url}`));
    ws.onmessage = (ev) => onMessage(String(ev.data));
  });
}

/** The server's own Room class, ticked by hand with its clock and randomness replaced. */
function playOffline(s: number): RoomResult {
  let a = s * 0x9e3779b1 >>> 0, now = 1e12, result: RoomResult | null = null;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Date.now = () => now;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { Room } = createRequire(import.meta.url)(absolute(headless, 'server.js')) as any, room = new Room('offline'), inbox: any[] = [];
  const onMessage = client((m) => inbox.push(m), (r) => { result = r; });
  const ws = { readyState: 1, send: onMessage }, p = room.addPlayerRecord({ name: 'Apex', ws });
  room.profiles.set(ws, { id: p.id, name: p.name, skin: p.skin, lastInputAt: 0 }); room.clients.add(ws);
  onMessage(JSON.stringify({ type: 'welcome', id: p.id }));
  while (!result) {
    now += 50; room.tick();
    for (const m of inbox.splice(0)) { if (m.type === 'angle') room.onAngle(ws, m.angle); else if (m.type === 'boost') room.onBoost(ws, m.on); else room.onRespawn(ws); }
  }
  return result;
}

async function offlineRooms(): Promise<RoomResult[]> {
  const out: RoomResult[] = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(rooms, availableParallelism()) }, async () => {
    while (next < rooms) {
      const i = next++;
      out[i] = await new Promise((ok, fail) => { const w = new Worker(fileURLToPath(import.meta.url), { argv: process.argv.slice(2), workerData: seed + i }); w.once('message', ok); w.once('error', fail); });
    }
  }));
  return out;
}

if (!isMainThread) { parentPort!.postMessage(playOffline(workerData as number)); process.exit(0); }
const res = headless ? await offlineRooms() : await Promise.all(Array.from({ length: rooms }, playOnline));
const f = (x: { mean: number; lo: number; hi: number }, d = 1) => `${x.mean.toFixed(d)} [${x.lo.toFixed(d)}, ${x.hi.toFixed(d)}]`;
const L = res.flatMap((r) => r.lives), B = res.flatMap((r) => r.bots), minutes = (rooms * seconds) / 60;
const sum = (a: Life[]) => a.reduce((x, l) => x + l.survivalS, 0), deaths = (a: Life[]) => a.filter((l) => l.ended).length;
const causes = L.reduce((a, l) => { if (l.cause) a[l.cause] = (a[l.cause] ?? 0) + 1; return a; }, {} as Record<string, number>);
const summary = {
  rooms, seconds, apex: { deathsPerMinute: deaths(L) / (sum(L) / 60), deaths: deaths(L), bestMass: meanCI(res.map((r) => Math.max(...r.lives.map((l) => l.peak))), 0), finalMass: meanCI(res.map((r) => r.finalMass), 0),
    firstAtEnd: res.filter((r) => r.finalRank === 1).length, leadFrac: meanCI(res.map((r) => r.leadFrac)), killsPerMinute: res.reduce((a, r) => a + r.kills, 0) / minutes, causes },
  bots: { lives: B.length, deathsPerMinute: deaths(B) / (sum(B) / 60), peakMass: meanCI(B.map((l) => l.peak), 0), bestInRoom: meanCI(res.map((r) => Math.max(...r.bots.map((l) => l.peak))), 0) },
  lateTicks: res.reduce((a, r) => a + r.lateFrac, 0) / rooms, planMs: res.reduce((a, r) => a + r.planMs, 0) / rooms,
};
console.log(`Apex: ${summary.apex.deaths} deaths (${summary.apex.deathsPerMinute.toFixed(2)}/min) best mass ${f(summary.apex.bestMass, 0)} final ${f(summary.apex.finalMass, 0)} leading ${(100 * summary.apex.leadFrac.mean).toFixed(0)}% of the time, #1 at end ${summary.apex.firstAtEnd}/${rooms}, kills ${summary.apex.killsPerMinute.toFixed(2)}/min ${JSON.stringify(causes)}`);
console.log(`Bots: ${summary.bots.deathsPerMinute.toFixed(2)} deaths/min, peak mass per life ${f(summary.bots.peakMass, 0)}, best bot in room ${f(summary.bots.bestInRoom, 0)}; late ticks ${(100 * summary.lateTicks).toFixed(1)}% plan ${summary.planMs.toFixed(1)} ms`);
if (out) writeFileSync(out, JSON.stringify({ game: 'DanielCooding/joguinho-da-cobra', params, view, summary, runs: res }, null, 1));
