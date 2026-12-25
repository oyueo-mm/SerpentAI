import { useEffect } from 'react';
import { t } from '../i18n';
import { ENVIRONMENTS, type Environment } from './environments';
import { Icon } from './kit';

export function LevelDots({ level }: { level: number }) {
  return (
    <span className="flex shrink-0 gap-1" aria-label={t.env.level(level)}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-2 w-2 rounded-full ${i <= level ? 'bg-current' : 'bg-current opacity-20'}`} />)}
    </span>
  );
}

/** Flat card fields, dealt so that no neighbour repeats. */
const FIELDS = ['#8ddcae', '#ffc83d', '#ff9ec7', '#ffa94d', '#9ad8fa', '#ff7a5c', '#c9b3ff', '#b6e05a', '#ffc83d'];

/** Full-screen gallery of arenas. */
export function EnvironmentPicker({ current, onPick, onClose }: { current: string | undefined; onPick: (e: Environment) => void; onClose: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-slate-50 p-4 sm:p-10" role="dialog" aria-modal="true" aria-label={t.env.title} data-testid="env-picker" onClick={onClose}>
      <div className="mx-auto max-w-6xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-4xl text-slate-900 sm:text-6xl">{t.env.title}</h2>
            <p className="mt-2 text-base text-slate-600">{t.env.hint}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-800 hover:bg-slate-300">{Icon.close}</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ENVIRONMENTS.map((e, i) => (
            <button key={e.id} type="button" onClick={() => onPick(e)} data-testid={`env-${e.id}`} aria-pressed={current === e.id} autoFocus={current === e.id}
              className={`env-card lift relative flex flex-col justify-start overflow-hidden rounded-[1.75rem] p-5 text-left text-leaf ${current === e.id ? 'ring-4 ring-slate-900 ring-offset-4 ring-offset-slate-50' : ''}`} style={{ background: FIELDS[i % FIELDS.length] }}>
              <svg viewBox="0 -2 200 66" preserveAspectRatio="xMinYMid meet" className="mb-3 h-16 w-full shrink-0" aria-hidden="true">
                <path className="env-snake" d="M-20 40C20 5 45 5 75 32S130 58 172 24" pathLength="100" fill="none" stroke="#17332a" strokeWidth="17" strokeLinecap="round" />
                <circle cx="169" cy="19" r="4.600" fill="#fff" /><circle cx="178" cy="27" r="4.600" fill="#fff" /><circle cx="170.500" cy="18" r="2.200" fill="#17332a" /><circle cx="179.500" cy="26" r="2.200" fill="#17332a" />
              </svg>
              <span className="flex items-center justify-between gap-2"><span className="display text-2xl">{e.name}</span><LevelDots level={e.level} /></span>
              <span className="mt-1.5 block text-sm font-medium leading-relaxed">{e.desc}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
