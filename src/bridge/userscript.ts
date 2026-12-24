import { SlitherPilot, type Command, type GamePage } from './slither';

/**
 * Browser entry point (bundled to dist-userscript/serpent-apex.user.js). Off until the player presses "T"; any press of
 * "T" hands control back immediately. A badge is visible whenever the script is loaded.
 */
const page = window as unknown as GamePage & Window;
const pilot = new SlitherPilot();
let on = false, last: Command | null = null, errors = 0;

const badge = document.createElement('div');
badge.style.cssText = 'position:fixed;left:12px;top:12px;z-index:99999;padding:6px 10px;border-radius:8px;font:12px system-ui;color:#fff;background:rgba(15,23,42,.75);pointer-events:none';
const show = (note = '') => {
  badge.textContent = on ? `Apex AI ON (T: 끄기) ${last ? `· ${last.reason} · ${last.ms.toFixed(1)} ms` : '· 대기'}${note}` : `Apex AI OFF (T: 켜기)${note}`;
};
const release = () => { on = false; last = null; page.setAcceleration?.(0); };

window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyT' || e.repeat || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  if (on) release(); else { on = true; errors = 0; }
  show();
});
setInterval(() => {
  if (!on) return;
  try {
    last = pilot.decide(page);
    if (last) SlitherPilot.apply(page, last);
    show();
  } catch (err) {
    // The page layout may differ from the documented one: stop instead of steering blindly.
    if (++errors >= 5) { release(); show(` · 중지: ${(err as Error).message}`); }
  }
}, 50);
const mount = () => { document.body.append(badge); show(); };
if (document.body) mount(); else window.addEventListener('DOMContentLoaded', mount);
