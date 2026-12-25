import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { buildFrame, type Frame } from '../render/frame';
import { interpolateFrame } from '../render/interp';
import { QUALITY, autoLevel, deviceHints } from '../render/quality';
import { NO_DEBUG, render } from '../render/renderer';
import { FIELD_THEME } from '../render/themes';
import { replay, type Clip } from './clip';

/** Half of the shown field, along the shorter side of the canvas (world units). */
const VIEW = 430;
/** How much of the frame around the arena may show. */
const EDGE = 40;

/** Plays a recorded match in a loop, following the champion. Stands still for visitors who prefer less motion. */
export function LiveField({ src, name }: { src: string; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState<{ length: number; kills: number } | null>(null);
  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext('2d')!;
    const q = QUALITY[autoLevel(deviceHints())], still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, gone = false, size = { w: 0, h: 0 }, visible = true, dirty = true;
    const resize = () => {
      const dpr = Math.min(q.dprCap, window.devicePixelRatio || 1), r = el.getBoundingClientRect();
      size = { w: r.width, h: r.height };
      el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true;
    };
    const ro = new ResizeObserver(resize), io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    ro.observe(el); io.observe(el); resize();
    setScore(null);
    void fetch(src).then((r) => r.json()).then((clip: Clip) => {
      if (gone) return;
      const open = () => { const m = replay(clip); while (m.tick < clip.from) m.step(); return m; };
      let m = open(), a: Frame = buildFrame(m, clip.focus, { debug: false, trail: [] }), b = a, acc = 0, last = performance.now(), shown = -1;
      let cx = m.world.snakes[clip.focus].x, cy = m.world.snakes[clip.focus].y;
      const tell = () => { const s = m.world.snakes[clip.focus]; shown = m.tick; setScore({ length: Math.round(s.length), kills: m.agents[clip.focus].record.kills }); };
      tell();
      const draw = (now: number) => {
        if (gone) return;
        raf = requestAnimationFrame(draw);
        const dt = Math.min(0.1, (now - last) / 1000);
        if (!visible || size.w === 0) { last = now; return; }
        if (q.maxFps && now - last < 1000 / q.maxFps - 2) return;
        last = now;
        if (!still) {
          acc += dt * 30;
          while (acc >= 1) {
            acc--;
            if (m.tick >= clip.to) { m = open(); const s = m.world.snakes[clip.focus]; cx = s.x; cy = s.y; b = buildFrame(m, clip.focus, { debug: false, trail: [] }); }
            a = b; m.step(); b = buildFrame(m, clip.focus, { debug: false, trail: [] });
          }
          if (m.tick - shown >= 10 || m.tick < shown) tell();
        } else if (!dirty) return;
        dirty = false;
        const f = interpolateFrame(a, b, still ? 1 : acc), s = f.snakes[clip.focus], k = still ? 1 : 1 - Math.exp(-dt * 5);
        cx += (s.x - cx) * k; cy += (s.y - cy) * k;
        const zoom = Math.min(size.w, size.h) / (2 * VIEW), inside = (v: number, half: number) => Math.max(half - EDGE, Math.min(f.worldSize - half + EDGE, v));
        render(ctx, f, { cx: inside(cx, size.w / 2 / zoom), cy: inside(cy, size.h / 2 / zoom), zoom }, size.w, size.h, { theme: FIELD_THEME, debug: NO_DEBUG, hud: false, labels: false, inspectId: clip.focus, smooth: true, quality: q });
      };
      raf = requestAnimationFrame(draw);
    }).catch(() => { /* the plain field stays */ });
    return () => { gone = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [src]);
  return (
    <div className="absolute inset-0 bg-field">
      <canvas ref={canvas} className="block h-full w-full" role="img" aria-label={t.home.fieldAria(name)} data-testid="live-field" />
      {score && (
        <dl className="absolute right-4 top-4 flex gap-5 rounded-2xl bg-bar px-5 py-3 text-paper lg:right-6 lg:top-6">
          {([[t.hud.length, score.length], [t.hud.kills, score.kills]] as const).map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-2"><dt className="text-sm font-semibold text-paper/80">{k}</dt><dd className="min-w-[1ch] text-xl font-extrabold tabular-nums sm:text-2xl">{v.toLocaleString('ko-KR')}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}
