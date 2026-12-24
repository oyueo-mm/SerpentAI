import { useEffect } from 'react';
import { t } from '../i18n';
import { ENVIRONMENTS, type Environment } from './environments';
import { Icon } from './kit';

export function LevelDots({ level }: { level: number }) {
  return (
    <span className="flex gap-0.5" aria-label={t.env.level(level)}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1.5 w-3 rounded-full ${i <= level ? (level >= 4 ? 'bg-rose-500' : level === 3 ? 'bg-amber-500' : 'bg-teal-500') : 'bg-slate-200'}`} />)}
    </span>
  );
}

/** Full-screen gallery of arenas. */
export function EnvironmentPicker({ current, onPick, onClose }: { current: string | undefined; onPick: (e: Environment) => void; onClose: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-slate-50/80 p-4 backdrop-blur-md sm:p-8" role="dialog" aria-modal="true" aria-label={t.env.title} data-testid="env-picker" onClick={onClose}>
      <div className="mx-auto max-w-4xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">{t.env.title}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{t.env.hint}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">{Icon.close}</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ENVIRONMENTS.map((e, i) => (
            <button key={e.id} type="button" onClick={() => onPick(e)} data-testid={`env-${e.id}`} aria-pressed={current === e.id} autoFocus={current === e.id}
              className={`env-card group relative flex flex-col justify-start overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm ${current === e.id ? 'border-sky-500' : 'border-slate-200 hover:border-slate-300'}`} style={{ animationDelay: `${i * 35}ms` }}>
              <svg viewBox="0 0 200 60" preserveAspectRatio="xMinYMid meet" className="mb-3 h-16 w-full shrink-0" aria-hidden="true">
                <defs><linearGradient id={`env-${e.id}`} x1="0" x2="1"><stop stopColor={e.colors[0]} /><stop offset="1" stopColor={e.colors[1]} /></linearGradient></defs>
                <path className="env-snake" d="M-20 40C20 5 45 5 75 32S130 58 172 24" pathLength="100" fill="none" stroke={`url(#env-${e.id})`} strokeWidth="13" strokeLinecap="round" />
                <circle cx="168" cy="22" r="2.6" fill="#fff" /><circle cx="175" cy="29" r="2.6" fill="#fff" />
              </svg>
              <span className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{e.name}</span><LevelDots level={e.level} /></span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-500">{e.desc}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
