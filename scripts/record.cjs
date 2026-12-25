// Records a watch-mode clip tick by tick (smooth even on a busy machine). Needs Playwright with Chromium, and ffmpeg.
//   node scripts/record.cjs <site url> <env id, or champion-score|hunt|survive> <follow: label prefix> <skip s> <length s> <out.mp4> [width height scale]
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const [url, env, follow, skip, len, out, w = 1280, h = 720, scale = 1] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale });
  const r = p.locator('[data-testid=page-watch]');
  if (env.startsWith('champion-')) {
    await p.goto(url);
    await p.getByTestId(env).click();
  } else {
    await p.goto(`${url}#watch`);
    await r.getByTestId('env-button').click();
    await r.getByTestId(`env-${env}`).click();
  }
  const secs = async () => { const [m, s] = (await r.getByTestId('sim-time').innerText()).split(':'); return +m * 60 + +s; };
  if (await r.getByTestId('analysis-panel').isVisible()) await r.getByTestId('toggle-analysis').click();
  if (+skip > 0) { await r.getByTestId('speed-max').click(); while ((await secs()) < +skip) await p.waitForTimeout(100); }
  await r.getByTestId('play-pause').click();
  await p.addStyleTag({ content: 'footer,[data-testid=dock]{display:none!important}' });
  await p.waitForTimeout(400);
  const row = r.getByTestId('hud-top').getByRole('button', { name: new RegExp(follow) }).first();
  if (await row.count()) await row.click();
  await p.evaluate(() => document.activeElement?.blur());
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < +len * 30; i++) {
    await p.keyboard.press('.');
    await p.evaluate(() => new Promise((f) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(f)), 12)));
    ff.stdin.write(await p.screenshot({ type: 'jpeg', quality: 93 }));
  }
  ff.stdin.end();
  await new Promise((f) => ff.on('close', f));
  await b.close();
})();
