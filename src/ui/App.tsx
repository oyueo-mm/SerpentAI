import { Suspense, lazy, useEffect, useState } from 'react';
import { t } from '../i18n';
import type { MlpModelFile } from '../policy/mlp';
import { Arena, type Launch } from './Arena';
import { Home } from './Home';
import { Icon, IconButton, Logo } from './kit';
import { loadModels } from './models';
import { setTheme, useTheme } from './theme';
import { LAB_MODES, MODES, type Mode } from './settings';

// Analysis pages load on demand so the game starts with a smaller bundle.
const TournamentView = lazy(() => import('./TournamentView').then((m) => ({ default: m.TournamentView })));
const EvolutionView = lazy(() => import('./EvolutionView').then((m) => ({ default: m.EvolutionView })));
const LabView = lazy(() => import('./LabView').then((m) => ({ default: m.LabView })));
const VisionView = lazy(() => import('./VisionView').then((m) => ({ default: m.VisionView })));
const CalibrationView = lazy(() => import('./CalibrationView').then((m) => ({ default: m.CalibrationView })));

function modeFromHash(): Mode {
  const h = window.location.hash.replace('#', '');
  return (MODES.includes(h as Mode) ? h : 'home') as Mode;
}

export function App() {
  const [mode, setMode] = useState<Mode>(modeFromHash);
  const [models, setModels] = useState<MlpModelFile[] | null>(null);
  const [modelErrors, setModelErrors] = useState<string[]>([]);
  const [visited, setVisited] = useState<Set<Mode>>(() => new Set([modeFromHash()]));

  useEffect(() => {
    void loadModels(import.meta.env.BASE_URL).then(({ files, errors }) => { setModels(files); setModelErrors(errors); });
    const onHash = () => setMode(modeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => { setVisited((v) => (v.has(mode) ? v : new Set([...v, mode]))); }, [mode]);

  const theme = useTheme();
  const inLab = LAB_MODES.includes(mode);
  const [launch, setLaunch] = useState<Launch | null>(null);
  const go = (m: Mode) => { window.location.hash = m; setMode(m); };

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800">
      <header className={`on-field z-50 flex h-14 shrink-0 items-center gap-1 bg-field px-3 sm:gap-3 sm:px-5 ${mode === 'home' ? '' : 'border-b-3 border-ink'}`}>
        <a href="#home" onClick={() => go('home')} className="flex min-h-11 items-center gap-2 rounded-full pr-2" aria-label="SerpentAI" aria-current={mode === 'home' ? 'page' : undefined}>
          <Logo />
          <span className="display hidden text-xl text-slate-900 sm:inline">SerpentAI</span>
        </a>
        <nav className="flex min-w-0 flex-1 items-center gap-1" aria-label="주 메뉴">
          {(['play', 'watch', 'lab'] as const).map((m) => {
            const target: Mode = m === 'lab' ? 'evolution' : m, on = m === 'lab' ? inLab : mode === m;
            return (
              <button key={m} type="button" onClick={() => go(target)} data-testid={`mode-${m}`} aria-current={on ? 'page' : undefined}
                className={`h-10 shrink-0 rounded-full px-3.5 text-[15px] font-bold transition-colors sm:px-4 ${on ? 'bg-sky-600 text-on-solid' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
                {m === 'lab' ? t.lab : t.modes[m]}
              </button>
            );
          })}
        </nav>
        <IconButton label={theme === 'night' ? t.theme.day : t.theme.night} onClick={() => setTheme(theme === 'night' ? 'day' : 'night')} testId="theme-toggle">{theme === 'night' ? Icon.sun : Icon.moon}</IconButton>
        <a href="https://github.com/oyueo-mm/SerpentAI" className="hidden min-h-10 items-center rounded-full px-3 text-[15px] font-bold text-slate-600 hover:bg-slate-100 md:flex" target="_blank" rel="noreferrer">GitHub</a>
      </header>
      {inLab && (
        <nav className="flex shrink-0 gap-1 overflow-x-auto bg-white px-3 pb-2 sm:px-5" aria-label={t.lab}>
          {LAB_MODES.map((m) => (
            <button key={m} type="button" onClick={() => go(m)} data-testid={`mode-${m}`} aria-current={mode === m ? 'page' : undefined}
              className={`min-h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold ${mode === m ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:text-slate-900'}`}>{t.modes[m]}</button>
          ))}
        </nav>
      )}
      {modelErrors.length > 0 && <div className="bg-amber-50 px-3 py-1 text-xs text-amber-700" role="alert" title={modelErrors.join('\n')}>{t.app.modelErrors(modelErrors.length)}</div>}
      <main className="relative min-h-0 flex-1">
        {mode === 'home' ? <Home go={go} launch={(l) => { setLaunch({ ...l, at: Date.now() }); go(l.mode); }} /> : null}
        {models === null ? (mode === 'home' ? null :
          <div className="flex h-full items-center justify-center text-sm text-slate-400">{t.common.loading}</div>
        ) : (
          <>
            {(['play', 'watch'] as const).map((m) => visited.has(m) && (
              <div key={m} className={mode === m ? 'h-full' : 'hidden'} data-testid={`page-${m}`}>
                <Arena mode={m} models={models} active={mode === m} launch={launch} />
              </div>
            ))}
            <Suspense fallback={<div className="p-6 text-sm text-slate-400">{t.common.loading}</div>}>
              {mode === 'tournament' && <TournamentView models={models} />}
              {mode === 'evolution' && <EvolutionView models={models} />}
              {mode === 'lab' && <LabView models={models} />}
              {mode === 'vision' && <VisionView />}
              {mode === 'calibration' && <CalibrationView />}
            </Suspense>
          </>
        )}
      </main>
    </div>
  );
}
