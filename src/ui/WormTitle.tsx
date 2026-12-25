import { useEffect, useRef } from 'react';

/** The name of the game written by living worms: they crawl in, breathe, watch the pointer and jump when touched. */
type Extra = 'crown' | 'brows' | 'lids';
interface Letter { x: number; d: string; color: string; dark: string; extra?: Extra }
const INK = '#14231b', WIDTH = 34, HEAD = 20;

/** Tail to head, in a box 140 high. The first three wear the champions' colours. */
const ROWS: { width: number; letters: Letter[] }[] = [
  { width: 330, letters: [
    { x: 0, d: 'M14 114C28 140 82 136 82 101C82 66 16 74 16 39C16 5 66 4 82 24', color: '#ffc93c', dark: '#cf9512', extra: 'crown' },
    { x: 117, d: 'M82 118C60 134 14 128 14 99C14 78 34 70 56 70C34 70 16 60 16 40C16 10 60 8 80 22', color: '#ff6242', dark: '#bd3f25', extra: 'brows' },
    { x: 229, d: 'M16 126L16 16L46 16C90 16 90 74 46 74C66 78 76 96 86 124', color: '#6fd0ff', dark: '#3f97c6', extra: 'lids' },
  ] },
  { width: 460, letters: [
    { x: 0, d: 'M16 126L16 16L46 16C94 16 94 82 46 82', color: '#ff9ac4', dark: '#c9668f' },
    { x: 112, d: 'M82 118C60 134 14 128 14 99C14 78 34 70 56 70C34 70 16 60 16 40C16 10 60 8 80 22', color: '#ffffff', dark: '#b9c7bf' },
    { x: 222, d: 'M16 126L16 18L92 122L92 18', color: '#a78bfa', dark: '#7558cf' },
    { x: 348, d: 'M52 34L52 124', color: '#ff9f45', dark: '#c46f1c' },
    { x: 348, d: 'M12 17L92 17', color: '#2fc6b0', dark: '#178877' },
  ] },
];

type P = [number, number];
/** Evenly spaced points along a path of absolute M, L and C commands. */
export function samplePath(d: string, gap = 5): P[] {
  const raw: P[] = [];
  for (const [, cmd, args] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const v = args.trim().split(/[\s,]+/).map(Number);
    if (cmd !== 'C') { raw.push([v[0], v[1]]); continue; }
    const [x0, y0] = raw[raw.length - 1];
    for (let i = 1; i <= 24; i++) {
      const t = i / 24, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
      raw.push([a * x0 + b * v[0] + c * v[2] + e * v[4], a * y0 + b * v[1] + c * v[3] + e * v[5]]);
    }
  }
  const out: P[] = [raw[0]];
  let left = gap;
  for (let i = 1; i < raw.length; i++) {
    let [x, y] = raw[i - 1];
    const [bx, by] = raw[i];
    for (let l = Math.hypot(bx - x, by - y); l >= left; l = Math.hypot(bx - x, by - y)) { x += ((bx - x) * left) / l; y += ((by - y) * left) / l; out.push([x, y]); left = gap; }
    left -= Math.hypot(bx - x, by - y);
  }
  out.push(raw[raw.length - 1]);
  return out;
}

interface Pose { d: string; x: number; y: number; angle: number }
/** The worm grown to `part` of its letter, with a wave of height `amp` running through its body. */
function pose(pts: P[], part: number, amp: number, t: number): Pose {
  const n = Math.max(2, Math.round(part * (pts.length - 1)) + 1), q: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = amp * Math.sin(i * 0.32 - t * 4);
    q.push([pts[i][0] - ((b[1] - a[1]) / l) * w, pts[i][1] + ((b[0] - a[0]) / l) * w]);
  }
  const h = q[n - 1], k = q[Math.max(0, n - 4)];
  return { d: `M${q.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`, x: h[0], y: h[1], angle: Math.atan2(h[1] - k[1], h[0] - k[0]) };
}

const deg = (a: number) => (a * 180) / Math.PI;
const place = (p: Pose) => `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${deg(p.angle).toFixed(1)})`;

function LetterWorm({ l, id }: { l: Letter; id: string }) {
  const p = pose(samplePath(l.d), 1, 0, 0);
  return (
    <g data-worm={id} transform={`translate(${l.x} 0)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <defs><path id={id} d={p.d} /></defs>
      <g transform="translate(0 7)"><use href={`#${id}`} stroke={INK} strokeWidth={WIDTH + 8} /><g data-head transform={place(p)}><circle r={HEAD + 4} fill={INK} /></g></g>
      <use href={`#${id}`} stroke={INK} strokeWidth={WIDTH + 8} /><g data-head transform={place(p)}><circle r={HEAD + 4} fill={INK} /></g>
      <g transform="translate(0 7)"><use href={`#${id}`} stroke={l.dark} strokeWidth={WIDTH} /><g data-head transform={place(p)}><circle r={HEAD} fill={l.dark} /></g></g>
      <use href={`#${id}`} stroke={l.color} strokeWidth={WIDTH} />
      <g data-head transform={place(p)}>
        <circle r={HEAD} fill={l.color} />
        {l.extra === 'crown' && <path d="M-3-12-19-16-11-6-23 0-11 6-19 16-3 12z" fill="#e5482d" stroke={INK} strokeWidth="3.5" />}
        {[-1, 1].map((k) => (
          <g key={k} transform={`translate(8 ${k * 9.5})`}>
            <circle r="9.5" fill="#fff" stroke={INK} strokeWidth="3" />
            <circle data-pupil cx="3" r="4.6" fill={INK} />
            {l.extra === 'brows' && <path d={`M-6.1 ${k * 7.3}A9.5 9.5 0 0 ${k > 0 ? 1 : 0} 1.3 ${k * -9.4}z`} fill={l.dark} stroke={INK} strokeWidth="3" />}
            {l.extra === 'lids' && <path d="M0-9.5a9.5 9.5 0 0 0 0 19z" fill={l.dark} stroke={INK} strokeWidth="3" />}
          </g>
        ))}
      </g>
    </g>
  );
}

export function WormTitle() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const worms = ROWS.flatMap((r, i) => r.letters.map((l, j) => {
      const g = el.querySelector<SVGGElement>(`[data-worm="w${i}${j}"]`)!;
      return { g, pts: samplePath(l.d), path: g.querySelector('path')!, heads: [...g.querySelectorAll('[data-head]')], pupils: [...g.querySelectorAll('[data-pupil]')], jump: -9, at: 0 };
    }));
    worms.forEach((w, i) => { w.at = i * 0.13; });
    let raf = 0, visible = true, mouse: P | null = null;
    const start = performance.now(), time = () => (performance.now() - start) / 1000;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!visible) return;
      const t = time();
      worms.forEach((w, i) => {
        const e = Math.max(0, Math.min(1, (t - w.at) / 0.9)), grown = 1 - (1 - e) ** 3, since = t - w.jump;
        const p = pose(w.pts, grown, 1.3 + 3.5 * (1 - grown) + (since < 1.2 ? 7 * (1 - since / 1.2) ** 2 : 0), t * (since < 1.2 ? 3 : 1) + i);
        w.path.setAttribute('d', p.d);
        const at = place(p);
        for (const h of w.heads) h.setAttribute('transform', at);
        w.g.style.visibility = t < w.at ? 'hidden' : '';
        let dx = 3.6, dy = 0;
        if (mouse) {
          const m = w.g.getScreenCTM()!, a = Math.atan2(mouse[1] - (m.d * p.y + m.f), mouse[0] - (m.a * p.x + m.e)) - p.angle;
          dx = Math.cos(a) * 4; dy = Math.sin(a) * 4;
        }
        for (const o of w.pupils) { o.setAttribute('cx', dx.toFixed(1)); o.setAttribute('cy', dy.toFixed(1)); }
      });
    };
    const look = (e: PointerEvent) => { mouse = [e.clientX, e.clientY]; };
    const poke = (e: Event) => { const g = (e.target as Element).closest?.('[data-worm]'), w = worms.find((x) => x.g === g); if (w && time() - w.jump > 0.6) w.jump = time(); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    window.addEventListener('pointermove', look);
    el.addEventListener('pointerover', poke); el.addEventListener('pointerdown', poke);
    draw();
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener('pointermove', look); el.removeEventListener('pointerover', poke); el.removeEventListener('pointerdown', poke); };
  }, []);
  return (
    <div ref={root} className="worm-title" aria-hidden="true">
      {ROWS.map((r, i) => (
        <svg key={i} viewBox={`0 0 ${r.width} 150`} style={{ width: `calc(var(--u) * ${r.width})` }} className="block overflow-visible">
          {r.letters.map((l, j) => <LetterWorm key={j} l={l} id={`w${i}${j}`} />)}
        </svg>
      ))}
    </div>
  );
}
