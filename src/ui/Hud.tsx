import { useEffect, useRef, type MutableRefObject } from 'react';
import { t } from '../i18n';
import type { Frame } from '../render/frame';
import type { Theme } from '../render/renderer';
import type { LeaderRow } from '../worker/protocol';

/** Small live map: every snake's body, the focused one highlighted. */
export function Minimap({ frame, theme }: { frame: MutableRefObject<Frame | null>; theme: Theme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, ctx = el.getContext('2d')!, S = el.width;
    const draw = () => {
      const f = frame.current;
      ctx.clearRect(0, 0, S, S);
      if (!f) return;
      const k = S / f.worldSize;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const s of f.snakes) {
        if (!s.alive) continue;
        const me = s.id === f.focusId, b = s.body, step = Math.max(2, 2 * Math.floor(b.length / 80));
        ctx.globalAlpha = me ? 1 : 0.6;
        ctx.strokeStyle = theme.snakes[s.skin % theme.snakes.length];
        ctx.lineWidth = Math.max(me ? 4 : 2.5, 2 * s.radius * k);
        ctx.beginPath(); ctx.moveTo(b[0] * k, b[1] * k);
        for (let i = step; i < b.length - 1; i += step) ctx.lineTo(b[i] * k, b[i + 1] * k);
        ctx.lineTo(s.x * k, s.y * k);
        ctx.stroke();
        if (me) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x * k, s.y * k, 4, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    };
    const id = setInterval(draw, 150);
    draw();
    return () => clearInterval(id);
  }, [frame, theme]);
  return <canvas ref={ref} width={240} height={240} className="h-20 w-20 rounded-xl border border-slate-200 bg-white/70 shadow-sm backdrop-blur sm:h-[120px] sm:w-[120px]" role="img" aria-label={t.hud.map} data-testid="minimap" />;
}

/** Top five, plus the followed snake when it ranks lower. */
export function TopList({ leaders, focusId, onSelect }: { leaders: LeaderRow[]; focusId: number; onSelect?: (id: number) => void }) {
  const rows = leaders.map((r, i) => ({ ...r, rank: i + 1 })).filter((r, i) => i < 5 || r.id === focusId);
  if (!rows.length) return null;
  const top = Math.max(1, leaders[0].length);
  return (
    <ol className="w-44 space-y-0.5 rounded-xl bg-white/75 p-1.5 text-xs shadow-sm backdrop-blur" aria-label={t.leaders.title} data-testid="hud-top">
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" disabled={!onSelect} onClick={() => onSelect?.(r.id)}
            className={`relative flex w-full items-center gap-1.5 overflow-hidden rounded-md px-1.5 py-1 text-left ${onSelect ? 'pointer-events-auto' : ''} ${r.id === focusId ? 'font-semibold text-sky-700' : 'text-slate-600'} ${r.alive ? '' : 'opacity-50'}`}>
            <span className="absolute inset-y-0 left-0 rounded-md bg-sky-500/15 transition-[width] duration-300" style={{ width: `${r.alive ? (100 * r.length) / top : 0}%` }} />
            <span className="relative w-4 tabular-nums text-slate-400">{r.rank}</span>
            <span className="relative flex-1 truncate">{r.label}</span>
            <span className="relative tabular-nums">{r.alive ? r.length.toFixed(0) : '–'}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
