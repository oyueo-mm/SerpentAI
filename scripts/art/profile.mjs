// Animated card for the GitHub profile: three real matches, one per champion.
// Usage: node scripts/art/profile.mjs <out dir> <PretendardVariable.woff2> [only frame]   (writes serpent[-m]-{light,dark}/NNN.png)
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, font, only] = process.argv.slice(2);
const FPS = 10, SECS = 3.4;
const SHOTS = [
  { id: 'score', start: 56.2, half: 230, color: '#ffc93c', word: '키우고', line: '먹이를 찾아 길어져요', stat: '길이' },
  { id: 'hunt', start: 53.4, half: 250, color: '#ff6242', word: '사냥하고', line: '앞길을 막아 잡아요', stat: '처치' },
  { id: 'survive', start: 72, half: 230, color: '#6fd0ff', word: '버틴다', line: '몸을 말고 살아남아요', stat: '생존' },
];
const js = (await build({ bundle: true, write: false, format: 'iife', stdin: { resolveDir: process.cwd(), loader: 'ts', contents: `
import { replay } from './src/ui/clip'; import { buildFrame } from './src/render/frame'; import { render, NO_DEBUG } from './src/render/renderer';
import { FIELD_THEME } from './src/render/themes'; import { QUALITY } from './src/render/quality';
window.shot = (clip, o, n, W, H) => {
  // The camera stands still in the middle of the way the champion takes.
  const step = 30 / ${FPS}, look = replay(clip); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  while (look.tick < o.start * 30) look.step();
  for (let i = 0; i < n * step; i++) { const s = look.world.snakes[clip.focus]; x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); look.step(); }
  const m = replay(clip), z = H / 2 / o.half, world = m.world.rules.worldSize, inside = (v, h) => Math.max(h - 40, Math.min(world - h + 40, v)), frames = [];
  while (m.tick < o.start * 30) m.step();
  for (let i = 0; i < n; i++) {
    const el = document.createElement('canvas'); el.width = W; el.height = H; const s = m.world.snakes[clip.focus];
    render(el.getContext('2d'), buildFrame(m, clip.focus, { debug: false, trail: [] }), { cx: inside((x0 + x1) / 2, W / 2 / z), cy: inside((y0 + y1) / 2, o.half), zoom: z }, W, H, { theme: FIELD_THEME, debug: NO_DEBUG, hud: false, labels: false, inspectId: clip.focus, smooth: true, quality: QUALITY.high });
    frames.push({ url: el.toDataURL('image/webp', .97), stat: o.id === 'score' ? Math.round(s.length).toLocaleString('en') : o.id === 'hunt' ? s.stats.kills + '마리' : Math.floor(m.tick / 30) + '초' });
    for (let k = 0; k < step; k++) m.step();
  }
  return frames;
};` } })).outputFiles[0].text;

const INK = '#14231b';
const eye = (k, extra, dark) => `<g transform="translate(8 ${k * 9.5})"><circle r="9.5" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="4" r="4.6" fill="${INK}"/>${extra === 'hunt' ? `<path d="M-6.1 ${k * 7.3}A9.5 9.5 0 0 ${k > 0 ? 1 : 0} 1.3 ${k * -9.4}z" fill="${dark}" stroke="${INK}" stroke-width="3"/>` : extra === 'survive' ? `<path d="M0-9.5a9.5 9.5 0 0 0 0 19z" fill="${dark}" stroke="${INK}" stroke-width="3"/>` : ''}</g>`;
const DARK = { score: '#cf9512', hunt: '#bd3f25', survive: '#3f97c6' };
const face = (s) => `<svg viewBox="-26 -26 52 52"><g transform="rotate(90)"><circle r="22" fill="${s.color}" stroke="${INK}" stroke-width="4"/>${s.id === 'score' ? `<path d="M-3-12-19-16-11-6-23 0-11 6-19 16-3 12z" fill="#e5482d" stroke="${INK}" stroke-width="3.5"/>` : ''}${eye(-1, s.id, DARK[s.id])}${eye(1, s.id, DARK[s.id])}</g></svg>`;
const page = (m, dark) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:P;src:url(data:font/woff2;base64,${readFileSync(font).toString('base64')});font-weight:45 920}
*{box-sizing:border-box;margin:0}body{width:${m ? 415 : 834}px;height:300px;font-family:P;background:transparent;letter-spacing:-.03em}
.card{position:relative;width:100%;height:300px;border-radius:16px;overflow:hidden;background:${dark ? '#151b23' : '#f6f8fa'}}
.card:after{content:'';position:absolute;inset:0;border-radius:16px;border:1px solid ${dark ? '#3d444d' : '#d1d9e0'}}
.art{position:absolute;inset:0 0 auto;height:215px;background:#cdeebb;overflow:hidden;color:${INK}}
h1{position:absolute;left:33px;top:29px;font-size:34px;font-weight:800;line-height:1.2}
.rows{position:absolute;left:31px;top:84px}.row{display:flex;align-items:center;height:38px;opacity:.38}.row.on{opacity:1}
.row svg{width:32px;height:32px;margin-right:9px}.row b{font-size:20px;font-weight:800;margin-right:12px}.row span{font-size:15px;font-weight:600;opacity:.8}
.view{position:absolute;right:33px;top:21px;width:450px;height:230px;border:3px solid ${INK};border-radius:18px;overflow:hidden;background:#8ed973}
.view img{display:block;width:100%;height:100%;object-fit:cover}
.chip{position:absolute;right:43px;top:31px;display:flex;gap:7px;align-items:center;height:32px;padding:0 13px;border:2.5px solid ${INK};border-radius:16px;font-size:15px;font-weight:700}
.chip b{font-weight:800;font-variant-numeric:tabular-nums}
.foot{position:absolute;left:19px;right:19px;top:215px;color:${dark ? '#f0f6fc' : '#1f2328'}}
.foot b{position:absolute;top:17px;font-size:20px;font-weight:700}.foot p{position:absolute;top:46px;font-size:14.5px;font-weight:450;color:${dark ? '#9198a1' : '#59636e'}}
.foot i{position:absolute;right:0;top:19px;font-style:normal;font-size:12.5px;font-weight:500;color:${dark ? '#56c9a3' : '#0f7b55'}}
${m ? `h1{left:19px;top:9px;font-size:24px}.rows{left:19px;top:40px;display:flex;gap:15px}.row{height:28px}.row svg{width:23px;height:23px;margin-right:5px}.row b{font-size:16px;margin:0}.row span{display:none}
.view{left:17px;right:17px;top:74px;width:auto;height:160px}.chip{right:26px;top:83px;height:27px;font-size:13px;padding:0 10px}` : ''}
</style><div class="card"><div class="art"><h1>지렁이 게임 AI</h1><div class="rows">${SHOTS.map((s) => `<div class="row">${face(s)}<b>${s.word}</b><span>${s.line}</span></div>`).join('')}</div>
<div class="view"><img></div><div class="chip"><span></span><b></b></div></div>
<div class="foot"><b>SerpentAI</b><p>세 AI의 경기를 보고, 직접 붙어 보기</p><i>플레이하기 →</i></div></div>`;

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const n = Math.round(FPS * SECS);
for (const m of [false, true]) {
  const maker = await b.newPage(); await maker.addScriptTag({ content: js });
  const W = m ? 750 : 888, H = m ? 308 : 448, frames = [];
  for (const [k, s] of SHOTS.entries()) for (const f of await maker.evaluate(([c, o, n, W, H]) => window.shot(c, o, n, W, H), [JSON.parse(readFileSync(`public/clips/${s.id}.json`, 'utf8')), s, n, W, H])) frames.push({ ...f, k });
  await Promise.all([false, true].map(async (dark) => {
    const p = await b.newPage({ viewport: { width: m ? 415 : 834, height: 300 }, deviceScaleFactor: 2 }), dir = `${out}/serpent${m ? '-m' : ''}-${dark ? 'dark' : 'light'}`;
    mkdirSync(dir, { recursive: true });
    await p.setContent(page(m, dark)); await p.evaluate(() => document.fonts.ready);
    for (let i = 0; i < frames.length; i++) {
      if (only !== undefined && i % n !== Number(only)) continue;
      await p.evaluate(async ([f, s]) => {
        const img = document.querySelector('.view img'); img.src = f.url; await img.decode();
        document.querySelectorAll('.row').forEach((r, k) => r.classList.toggle('on', k === f.k));
        const c = document.querySelector('.chip'); c.style.background = s.color; c.children[0].textContent = s.stat; c.children[1].textContent = f.stat;
      }, [frames[i], SHOTS[frames[i].k]]);
      writeFileSync(`${dir}/${String(i).padStart(3, '0')}.png`, await p.screenshot({ omitBackground: true }));
    }
  }));
}
await b.close();
