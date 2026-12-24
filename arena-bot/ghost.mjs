// Watch Apex play as a ghost in the live arena:  node arena-bot/ghost.mjs <ghost binary> <seconds> <out dir> [novideo]
// Opens the public spectator page, feeds its stream to the ghost and draws the ghost into the same page. Read only.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { renameSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [bin, secs, out, noVideo] = process.argv.slice(2), GID = 999000001, NAME = 'Apex (ghost)';
const g = spawn(bin, [], { stdio: ['pipe', 'pipe', 'inherit'] }), feed = (s) => g.stdin.write(s + '\n');
const names = new Map(), lives = [], series = [];
let page = null, ticks = 0, m = 0, blocked = 0, alive = false, stats = {}, inject = () => {};
const world = (d) => {
  for (const b of Object.values(d.bots)) { names.set(b.id, b.name); feed(`W ${b.id} ${b.mass} ${b.snake_segments.length} ${b.snake_segments.map((s) => `${s.pos_x} ${s.pos_y}`).join(' ')}`); }
};
const onServer = (raw) => {
  const d = JSON.parse(raw);
  if (d.t === 'WorldUpdate') { world(d); for (const f of Object.values(d.food ?? {})) feed(`F ${f.id} ${f.pos_x} ${f.pos_y} ${f.value}`); }
  else if (d.t === 'BotSpawn') world({ bots: [d.bot] });
  else if (d.t === 'BotKill') feed(`K ${d.victim_id}`);
  else if (d.t === 'FoodSpawn') for (const f of d.items) feed(`F ${f.id} ${f.pos_x} ${f.pos_y} ${f.value}`);
  else if (d.t === 'FoodConsume') feed(`E ${d.items.map((i) => i.food_id).join(' ')}`);
  else if (d.t === 'FoodDecay') feed(`E ${d.items.join(' ')}`);
  else if (d.t === 'BotMoveHead') for (const b of d.items) feed(`M ${b.bot_id} ${b.m} ${b.p.map((p) => p.join(' ')).join(' ')}`);
  else if (d.t === 'Tick') { ticks++; feed('T'); }
  else if (d.t === 'BotStats') { stats = d.data; if (alive) d.data[GID] = { n: m, c: 0, h: 0, m }; return JSON.stringify(d); }
  return raw;
};
createInterface({ input: g.stdout }).on('line', (l) => {
  const a = l.split(' ');
  if (a[0] === 'S') { alive = true; m = 5; inject({ t: 'BotSpawn', bot: { id: GID, db_id: 0, name: NAME, color: [0x22d3ee, 0x22d3ee, 0x10b981, 0x10b981, 0x8b5cf6, 0x8b5cf6], face: 0, dog_tag: 0, heading: 0, mass: 5, segment_radius: 1, snake_segments: [{ pos_x: +a[1], pos_y: +a[2] }, { pos_x: +a[1], pos_y: +a[2] }] } }); }
  else if (a[0] === 'P') {
    m = +a[1]; blocked = +a[2]; const k = +a[3], p = []; for (let i = 0; i < k; i++) p.push([+a[4 + 2 * i], +a[5 + 2 * i]]);
    inject({ t: 'BotMoveHead', items: [{ bot_id: GID, m, p }] });
    const eaten = a.slice(4 + 2 * k); if (eaten.length) inject({ t: 'FoodConsume', items: eaten.map((f) => ({ food_id: +f, bot_id: GID })) });
  } else if (a[0] === 'D') { alive = false; lives.push({ killedBy: names.get(+a[1]), peak: +a[2], seconds: +a[3] / 60, blocked: +a[4] }); console.log('died', JSON.stringify(lives.at(-1))); inject({ t: 'BotKill', killer_id: +a[1], victim_id: GID }); }
});
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...(noVideo ? {} : { recordVideo: { dir: out, size: { width: 1280, height: 720 } } }) });
page = await c.newPage();
await page.routeWebSocket(/schlangen\.timon\.ch\/websocket/, (ws) => {
  const server = ws.connectToServer();
  if (!noVideo) inject = (x) => ws.send(JSON.stringify(x));
  server.onMessage((raw) => { const t = onServer(String(raw)); if (!noVideo) ws.send(t); });
});
await page.goto('https://schlangen.timon.ch/watch/');
if (!noVideo) await page.addScriptTag({ content: `setInterval(() => { try { if (game.vis.follow_name !== '${NAME}') game.vis.FollowName('${NAME}', false); game.vis.viewport.setZoom(Math.max(0.45, Math.min(1.6, window.apexZoom || 1.4)), true); } catch (e) { window.err = String(e); } }, 500);` });
const peakRank = () => 1 + Object.entries(stats).filter(([id, s]) => +id !== GID && s.m > m).length;
for (let t = 0; t < +secs; t += 10) {
  await page.waitForTimeout(10000);
  if (!noVideo) await page.evaluate((mm) => { window.apexZoom = 1.6 / (1 + Math.pow(mm, 0.3) / 9); }, m).catch(() => {});
  if (t === 60) await (async () => { // second connection: does our reconstruction still match the server?
    const q = await c.newPage(); let done = false;
    q.on('websocket', (w) => w.on('framereceived', (f) => { if (done) return; const d = JSON.parse(String(f.payload)); if (d.t === 'WorldUpdate') { done = true; for (const x of Object.values(d.bots)) if (x.mass > 300 && names.has(x.id)) feed(`W ${x.id} ${x.mass} ${x.snake_segments.length} ${x.snake_segments.map((s) => `${s.pos_x} ${s.pos_y}`).join(' ')}`); } }));
    await q.goto('https://schlangen.timon.ch/watch/'); await q.waitForTimeout(2500); await q.close();
  })();
  series.push({ t: t + 10, ticks, mass: Math.round(m), rank: peakRank(), of: Object.keys(stats).length, blocked, alive });
  console.log(JSON.stringify(series.at(-1)));
}
if (!noVideo) await page.screenshot({ path: `${out}/end.png` });
const err = await page.evaluate(() => window.err).catch(() => null);
await c.close(); if (!noVideo) renameSync(await page.video().path(), `${out}/ghost.webm`);
await b.close(); g.stdin.end();
writeFileSync(`${out}/ghost.json`, JSON.stringify({ lives, series, board: Object.entries(stats).map(([id, s]) => [names.get(+id), Math.round(s.m)]).sort((x, y) => y[1] - x[1]) }, null, 1));
console.log('err', err);
