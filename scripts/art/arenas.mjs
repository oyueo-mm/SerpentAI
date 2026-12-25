// Draws the arena tiles and share pictures with the game's own renderer, from real matches.
// Usage: node scripts/art/arenas.mjs   (needs Playwright's Chromium; CHROMIUM_PATH picks another one)
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const entry = `
import { Match } from './src/sim/match'; import { buildFrame } from './src/render/frame'; import { render, NO_DEBUG } from './src/render/renderer';
import { FIELD_THEME } from './src/render/themes'; import { QUALITY } from './src/render/quality';
import { ENVIRONMENTS } from './src/ui/environments'; import { defaultArena, toMatchConfig } from './src/ui/settings';
window.ids = ENVIRONMENTS.map((e) => e.id);
window.shot = (id, seconds, W, H) => {
  const e = ENVIRONMENTS.find((x) => x.id === id), base = defaultArena('watch');
  const c = toMatchConfig('watch', { ...base, env: id, bots: id === 'mixed' ? base.bots : e.bots, foodTarget: e.foodTarget, seed: 21 });
  // The busiest spot of the match: whole heads and long bodies count, a sliver of wall may show.
  const m = new Match(c), size = m.world.rules.worldSize, half = 330, wide = half * W / H, edge = 50;
  let best, n = -1;
  for (; m.tick < seconds * 30; m.step()) {
    if (m.tick < 600 || m.tick % 60) continue;
    const alive = m.world.snakes.filter((s) => s.alive);
    for (const f of alive) for (const [dx, dy] of [[0, 0], [-300, 0], [300, 0], [0, -180], [0, 180]]) {
      const x = Math.max(wide - edge, Math.min(size - wide + edge, f.x + dx)), y = Math.max(half - edge, Math.min(size - half + edge, f.y + dy));
      let k = 0;
      for (const s of alive) {
        if (Math.abs(s.x - x) < wide * .85 && Math.abs(s.y - y) < half * .8) k += 1.5;
        let inside = 0; for (let i = 0; i < s.body.vertexCount; i++) if (Math.abs(s.body.vx(i) - x) < wide && Math.abs(s.body.vy(i) - y) < half) inside++;
        k += Math.min(2.5, inside / Math.max(1, s.body.vertexCount) * s.length / 500);
      }
      if (k > n) { n = k; best = { x, y, f: buildFrame(m, 0, { debug: false, trail: [] }) }; }
    }
  }
  const el = document.createElement('canvas'); el.width = W; el.height = H;
  render(el.getContext('2d'), best.f, { cx: best.x, cy: best.y, zoom: H / (2 * half) }, W, H, { theme: FIELD_THEME, debug: NO_DEBUG, hud: false, labels: false, inspectId: 0, smooth: true, quality: QUALITY.high });
  return el.toDataURL('image/webp', 0.86).split(',')[1];
};`;
const js = (await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
mkdirSync('public/art', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }), probe = await browser.newPage();
await probe.addScriptTag({ content: js });
const ids = await probe.evaluate(() => window.ids), queue = [...ids];
await Promise.all([0, 1, 2].map(async () => {
  const p = await browser.newPage();
  await p.addScriptTag({ content: js });
  for (let id; (id = queue.shift()); ) writeFileSync(`public/art/arena-${id}.webp`, Buffer.from(await p.evaluate(([i]) => window.shot(i, 60, 1080, 600), [id]), 'base64'));
}));
await browser.close();
