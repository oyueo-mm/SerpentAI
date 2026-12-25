import { useEffect } from 'react';
import { t } from '../i18n';
import { environment, type Environment } from './environments';
import { ArenaTiles } from './Home';
import { Icon } from './kit';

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
            <h2 className="display text-3xl text-slate-900 sm:text-5xl">{t.env.title}</h2>
            <p className="mt-2 text-base text-slate-600">{t.env.hint}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-800 hover:bg-slate-300">{Icon.close}</button>
        </div>
        <ArenaTiles current={current ?? ''} prefix="env" onPick={(id) => onPick(environment(id)!)} />
      </div>
    </div>
  );
}
