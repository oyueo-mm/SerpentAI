// README animations from the home-page matches. Usage: node scripts/art/gifs.mjs <id> <start s> <seconds> <half view> <out.gif>  (needs ffmpeg)
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const [id, start, secs, half, out] = process.argv.slice(2);
const js = (await build({ bundle: true, write: false, format: 'iife', stdin: { resolveDir: process.cwd(), loader: 'ts', contents: `
import { replay } from './src/ui/clip'; import { buildFrame } from './src/render/frame'; import { render, NO_DEBUG } from './src/render/renderer';
import { FIELD_THEME } from './src/render/themes'; import { QUALITY } from './src/render/quality';
window.open_ = (clip, start) => { const m = replay(clip); while (m.tick < start * 30) m.step(); const s = m.world.snakes[clip.focus]; window.st = { clip, m, cx: s.x, cy: s.y }; };
window.next = (half, W, H) => { const { clip, m } = st, s = m.world.snakes[clip.focus]; for (let i = 0; i < 2; i++) m.step();
  st.cx += (s.x - st.cx) * .25; st.cy += (s.y - st.cy) * .25;
  const z = H / 2 / half, world = m.world.rules.worldSize, inside = (v, h) => Math.max(h - 40, Math.min(world - h + 40, v)), el = document.createElement('canvas'); el.width = W; el.height = H;
  render(el.getContext('2d'), buildFrame(m, clip.focus, { debug: false, trail: [] }), { cx: inside(st.cx, W / 2 / z), cy: inside(st.cy, half), zoom: z }, W, H, { theme: FIELD_THEME, debug: NO_DEBUG, hud: false, labels: false, inspectId: clip.focus, smooth: true, quality: QUALITY.high });
  return el.toDataURL('image/png').split(',')[1]; };` } })).outputFiles[0].text;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }), p = await b.newPage(), dir = mkdtempSync(`${tmpdir()}/gif-`);
await p.addScriptTag({ content: js });
await p.evaluate(([c, s]) => window.open_(c, s), [JSON.parse(readFileSync(`public/clips/${id}.json`, 'utf8')), Number(start)]);
for (let i = 0; i < secs * 15; i++) writeFileSync(`${dir}/${String(i).padStart(4, '0')}.png`, Buffer.from(await p.evaluate((h) => window.next(h, 640, 400), Number(half)), 'base64'));
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', `${dir}/%04d.png`, '-vf', 'split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', out]);
