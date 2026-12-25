import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { MlpModelFile } from '../policy/mlp';
import { RULES_VERSION } from '../sim/config';
import type { MatchJSON } from '../sim/match';
import { AnalysisPanel } from './AnalysisPanel';
import { CameraController, type CameraMode } from '../render/camera';
import { AutoQuality, QUALITY, autoLevel, deviceHints, loadQualitySetting, saveQualitySetting, type QualityLevel, type QualitySetting } from '../render/quality';
import type { Camera } from '../render/renderer';
import { GameCanvas } from './GameCanvas';
import { Icon, IconButton, downloadText, formatTime } from './kit';
import { SettingsPanel } from './SettingsPanel';
import { DAY_THEME, NIGHT_THEME } from '../render/themes';
import { EnvironmentPicker } from './EnvironmentPicker';
import { environment, type Environment } from './environments';
import { Minimap, TopList } from './Hud';
import { useTheme } from './theme';
import { DEFAULT_UI, defaultArena, toMatchConfig, type ArenaSettings, type UiSettings } from './settings';
import { SpeedControl } from './SpeedControl';
import { TouchControls } from './TouchControls';
import { useSimulation } from './useSimulation';

interface ExperimentFile {
  format: 'serpent-experiment';
  version: 1;
  rulesVersion: string;
  savedAt: string;
  mode: 'play' | 'watch';
  arena: ArenaSettings;
  snapshot: MatchJSON;
}

interface Props {
  mode: 'play' | 'watch';
  models: MlpModelFile[];
  active: boolean;
  launch?: Launch | null;
}

/** A match requested from another page (home screen). */
export interface Launch { mode: 'play' | 'watch'; env: string; /** Policy to follow (watch). */ focus?: string; at: number }

/** Play / Watch page. Each arena owns its own simulation worker, so switching pages keeps both matches. */
function loadBest(): number {
  try { return Number(localStorage.getItem('serpent.best')) || 0; } catch { return 0; }
}

/** Below the lg breakpoint the drawers overlay the game, so only one may be open at a time. */
const narrow = () => typeof window !== 'undefined' && window.innerWidth < 1024;

export function Arena({ mode, models, active, launch }: Props) {
  const sim = useSimulation();
  // View-only camera: lives outside the simulation and survives selection, speed changes and restarts.
  const [camera] = useState(() => new CameraController());
  const [camMode, setCamMode] = useState<CameraMode>('follow');
  useEffect(() => camera.onModeChange(setCamMode), [camera]);
  const view = useRef<{ cam: Camera; w: number; h: number } | null>(null);
  // Graphics quality: render-only (the worker's simulation never sees it).
  const [qualitySetting, setQualitySetting] = useState<QualitySetting>(loadQualitySetting);
  const [autoLvl, setAutoLvl] = useState<QualityLevel>(() => autoLevel(deviceHints()));
  const autoQ = useRef(new AutoQuality(autoLvl));
  const level: QualityLevel = qualitySetting === 'auto' ? autoLvl : qualitySetting;
  const changeQuality = (q: QualitySetting) => { setQualitySetting(q); saveQualitySetting(q); };
  const theme = useTheme() === 'night' ? NIGHT_THEME : DAY_THEME;
  const learnedIds = models.map((m) => m.id);
  const [arena, setArena] = useState<ArenaSettings>(() => defaultArena(mode, learnedIds));
  const [applied, setApplied] = useState<ArenaSettings>(arena);
  const [ui, setUi] = useState<UiSettings>(() => ({ ...DEFAULT_UI, rightOpen: mode === 'watch' && typeof window !== 'undefined' && window.innerWidth >= 1100 }));
  const [running, setRunning] = useState(true);
  const [inspectId, setInspectId] = useState(0);
  const [fps, setFps] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [help, setHelp] = useState(mode === 'play');
  const [picker, setPicker] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const touch = useRef<{ heading: number | null; boost: boolean }>({ heading: null, boost: false });
  const fileInput = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const launched = useRef(0);

  const star = useRef('apex');
  /** The champion the visitor challenged on the home page: always in the match. */
  const rival = useRef<string | undefined>(undefined);
  const focusFor = (a: ArenaSettings) => (mode === 'play' ? 0 : Math.max(0, toMatchConfig(mode, a).agents.findIndex((x) => x.policy === star.current)));

  const start = useCallback((a: ArenaSettings) => {
    const focus = focusFor(a);
    sim.api.init(toMatchConfig(mode, a), models, focus, true);
    sim.api.setSpeed(ui.speed);
    setInspectId(focus);
    setRunning(true);
  }, [sim.api, models, ui.speed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start when the page becomes active; pause when leaving.
  useEffect(() => {
    if (!active) { sim.api.setRunning(false); return; }
    if (launch && launch.mode === mode && launch.at !== launched.current) {
      launched.current = launch.at;
      started.current = true;
      star.current = launch.focus ?? 'apex';
      rival.current = launch.focus;
      pickEnv(environment(launch.env) ?? environment('mixed')!);
    } else if (!started.current) { started.current = true; start(applied); }
    else sim.api.setRunning(running);
  }, [active, launch]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (active) sim.api.debug(ui.rightOpen || Object.values(ui.debug).some(Boolean)); }, [active, ui.rightOpen, ui.debug, sim.api]);
  useEffect(() => { if (active) sim.api.focus(inspectId); }, [active, inspectId, sim.api]);
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(null), 4000); return () => clearTimeout(id); }, [notice]);
  useEffect(() => { if (sim.ui.ended) setRunning(false); }, [sim.ui.ended]);
  useEffect(() => { if (!active || !help) return; const id = setTimeout(() => setHelp(false), 9000); return () => clearTimeout(id); }, [active, help]);

  const toggleRun = () => { const r = !running; setRunning(r); sim.api.setRunning(r); };
  const step = () => { setRunning(false); sim.api.step(); };
  const restart = (seedBump = 0) => {
    const next = { ...arena, seed: arena.seed + seedBump };
    setArena(next);
    setApplied(next);
    start(next);
  };
  const pickEnv = (e: Environment) => {
    const base = defaultArena(mode, learnedIds);
    // The followed AI always takes part, whatever the arena's own line-up is.
    const own = e.id === 'mixed' ? base.bots : e.bots;
    const guest = mode === 'watch' ? star.current : rival.current;
    const bots = guest ? { ...own, [guest]: Math.max(1, own[guest] ?? 0) } : own;
    const next = { ...base, env: e.id, bots, foodTarget: e.foodTarget, actionDelay: e.actionDelay ?? 0, seed: arena.seed + 1 };
    setPicker(false);
    setArena(next);
    setApplied(next);
    start(next);
  };
  const setSpeed = (s: number) => { setUi((u) => ({ ...u, speed: s })); sim.api.setSpeed(s); };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, select, textarea')) return;
      if (e.code === 'KeyP') toggleRun();
      else if (e.key === '.') step();
      else if (e.code === 'Enter' && mode === 'play' && humanDead) restart(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = async () => {
    const snapshot = await sim.api.save();
    const file: ExperimentFile = { format: 'serpent-experiment', version: 1, rulesVersion: RULES_VERSION, savedAt: new Date().toISOString(), mode, arena: applied, snapshot };
    downloadText(`serpent-${mode}-seed${applied.seed}-t${Math.round(sim.ui.time)}.json`, JSON.stringify(file));
    setNotice(t.app.saved);
  };
  const load = async (f: File) => {
    try {
      const exp = JSON.parse(await f.text()) as ExperimentFile;
      if (exp.format !== 'serpent-experiment') throw new Error('serpent-experiment 파일이 아닙니다');
      if (exp.rulesVersion !== RULES_VERSION) throw new Error(`${exp.rulesVersion} 규칙의 파일입니다 (현재 ${RULES_VERSION})`);
      setArena(exp.arena);
      setApplied(exp.arena);
      sim.api.load(exp.snapshot, models, mode === 'play' ? 0 : inspectId);
      sim.api.setRunning(false);
      setRunning(false);
      setNotice(t.app.loadedState);
    } catch (err) {
      setNotice(t.app.loadFailed(err instanceof Error ? err.message : String(err)));
    }
  };

  const me = sim.ui.leaders.find((r) => r.id === 0);
  const humanDead = mode === 'play' && me !== undefined && !me.alive;
  const rank = sim.ui.leaders.filter((r) => r.alive).findIndex((r) => r.id === 0) + 1;
  // Personal best and kill streak (play mode only; kept in this browser).
  const [best, setBest] = useState(loadBest);
  const [life, setLife] = useState({ peak: 0, kills0: 0, time: 0, record: false });
  const [toast, setToast] = useState<{ n: number; at: number } | null>(null);
  const seenKills = useRef(0);
  useEffect(() => {
    if (mode !== 'play' || !me) return;
    if (me.kills > seenKills.current) setToast((x) => ({ n: x && Date.now() - x.at < 6000 ? x.n + 1 : 1, at: Date.now() }));
    seenKills.current = me.kills;
    if (sim.ui.time < 0.5) setLife({ peak: me.length, kills0: 0, time: 0, record: false });
    else if (me.alive) setLife((l) => ({ ...l, peak: Math.max(l.peak, me.length), time: sim.ui.time, record: l.record || me.length > best + 1 }));
    else if (life.peak > best) { setBest(life.peak); try { localStorage.setItem('serpent.best', String(Math.floor(life.peak))); } catch { /* storage blocked */ } }
  }, [sim.ui.tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 1800); return () => clearTimeout(id); }, [toast]);
  const env = environment(applied.env) ?? environment('mixed')!;
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative flex min-h-0 flex-1">
        {ui.settingsOpen && (
          <aside className="absolute inset-y-0 left-0 z-30 w-[min(20rem,90vw)] bg-white lg:static">
            <SettingsPanel quality={qualitySetting} effectiveQuality={level} onQuality={changeQuality} arena={arena} onArena={setArena} ui={ui} onUi={setUi} models={models} onApply={() => { restart(0); }} onClose={() => setUi({ ...ui, settingsOpen: false })} />
          </aside>
        )}
        <div className="relative min-w-0 flex-1">
          <GameCanvas
            frame={sim.frame} prevFrame={sim.prevFrame} frameAt={sim.frameAt} tickInterval={sim.tickInterval} debug={ui.debug} labels={ui.labels} hud smooth
            camera={camera} inspectId={inspectId} onControl={mode === 'play' ? sim.api.human : undefined} touch={mode === 'play' ? touch : undefined}
            onSelect={mode === 'watch' ? setInspectId : undefined} quality={QUALITY[level]} theme={theme}
            onFps={(v) => { setFps(v); if (qualitySetting === 'auto' && active) { const l = autoQ.current.observe(v); if (l !== autoLvl) setAutoLvl(l); } }}
            onView={(cam, w, h) => { view.current = { cam, w, h }; }}
          />
          {camMode !== 'follow' && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-toast px-4 py-1.5 text-xs font-semibold text-on-solid" data-testid="camera-hint">
              {camMode === 'free' ? t.camera.freeHint : t.camera.overviewHint}
            </div>
          )}
          <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-2" data-testid="hud">
            <div className="flex gap-2">
              {mode === 'play' && me && (
                <div className="flex items-baseline gap-3 rounded-3xl bg-hud/85 px-5 py-2.5 text-sm">
                  <span className="display text-4xl leading-none tabular-nums text-slate-900" data-testid="my-length" aria-label={t.hud.length}>{me.alive ? me.length.toFixed(0) : 0}</span>
                  {me.alive && rank > 0 && <span className="text-slate-500">{t.hud.rank} <b className="tabular-nums text-slate-800">{rank}</b></span>}
                  <span className="text-slate-500">{t.hud.kills} <b className="tabular-nums text-slate-800">{me.kills}</b></span>
                </div>
              )}
              <div className="flex items-center rounded-3xl bg-hud/85 px-4 py-2 text-sm font-semibold tabular-nums text-slate-700" data-testid="sim-time">{formatTime(sim.ui.time)}</div>
            </div>
            {!ui.rightOpen && <span className="hidden sm:block"><TopList leaders={sim.ui.leaders} focusId={mode === 'play' ? 0 : inspectId} onSelect={mode === 'watch' ? setInspectId : undefined} /></span>}
          </div>
          {!(mode === 'play' && help && !coarse) && <div className="pointer-events-none absolute right-3 top-3"><Minimap frame={sim.frame} theme={theme} /></div>}
          {toast && !humanDead && <div key={toast.at} className="pop pointer-events-none absolute inset-x-0 top-1/4 text-center display text-6xl text-sky-600" role="status" data-testid="kill-toast">{t.hud.killToast(toast.n)}</div>}
          {mode === 'play' && help && !coarse && (
            <div className="absolute right-3 top-3 max-w-xs space-y-1 rounded-3xl bg-hud/85 p-5 text-sm text-slate-600" data-testid="controls-help">
              <div className="mb-1 flex items-center justify-between"><span className="font-semibold text-slate-800">{t.controls.title}</span><button type="button" onClick={() => setHelp(false)} className="text-slate-400 hover:text-slate-700" aria-label={t.common.close}>{Icon.close}</button></div>
              <p>{t.controls.mouse}</p><p>{t.controls.keys}</p><p>{t.controls.pause}</p><p>{t.controls.camera}</p>
            </div>
          )}
          {humanDead && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50/70" data-testid="death-overlay">
              <div className="pop w-[min(24rem,92vw)] rounded-3xl bg-paper p-8 text-center text-leaf">
                <div className="text-base font-bold">{t.hud.dead}</div>
                <div className="mt-1 display text-8xl tabular-nums" data-testid="final-length">{life.peak.toFixed(0)}</div>
                <div className={`mt-1 text-sm font-bold ${life.record ? 'text-[#a8280f]' : ''}`}>{life.record ? t.hud.newBest : `${t.hud.best} ${best.toFixed(0)}`}</div>
                <div className="mt-4 flex justify-center gap-6 text-base">
                  <span>{t.hud.kills} <b className="tabular-nums">{me?.kills ?? 0}</b></span>
                  <span>{t.hud.lived} <b className="tabular-nums">{formatTime(life.time)}</b></span>
                </div>
                <button type="button" onClick={() => restart(1)} data-testid="respawn" className="key mt-6 h-14 w-full rounded-2xl text-lg font-extrabold">{t.hud.respawn}</button>
                <button type="button" onClick={() => setPicker(true)} className="mt-3 h-11 w-full rounded-2xl text-base font-bold hover:bg-leaf/10">{t.env.other}</button>
              </div>
            </div>
          )}
          {sim.ui.ended && mode === 'watch' && <div className="absolute inset-x-0 top-14 mx-auto w-fit rounded-full bg-white px-4 py-2 text-sm font-bold">{t.hud.ended}</div>}
          {mode === 'play' && coarse && !humanDead && <TouchControls state={touch} />}
          {picker && <EnvironmentPicker current={env.id} onPick={pickEnv} onClose={() => setPicker(false)} />}
          {notice && <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full bg-toast px-4 py-2 text-sm font-semibold text-on-solid" role="status">{notice}</div>}
          {sim.ui.error && <div className="absolute inset-x-3 top-14 z-20 rounded-2xl bg-rose-50 px-4 py-2 text-xs text-rose-700" role="alert">{t.app.workerError(sim.ui.error)}</div>}
        </div>
        {ui.rightOpen && (
          <aside className="absolute inset-y-0 right-0 z-30 w-[min(20rem,90vw)] bg-white lg:static">
            <AnalysisPanel frame={sim.frame} inspectId={inspectId} onInspect={setInspectId} leaders={sim.ui.leaders} records={sim.ui.records} stats={sim.ui.stats} fps={fps} time={sim.ui.time} models={models} view={view}
              sensingSetting={applied.sensing} perception={ui.debug.perception} onPerception={(v) => setUi((u) => ({ ...u, debug: { ...u.debug, perception: v } }))} />
          </aside>
        )}
      </div>
      <footer className="flex h-14 shrink-0 items-center gap-0.5 bg-white px-2 sm:px-4" data-testid="dock">
        <IconButton label={running ? t.dock.pause : t.dock.play} onClick={toggleRun} testId="play-pause">{running ? Icon.pause : Icon.play}</IconButton>
        <span className="hidden sm:contents"><IconButton label={t.dock.step} onClick={step} testId="step">{Icon.step}</IconButton></span>
        <IconButton label={t.dock.reset} onClick={() => restart(1)} testId="reset">{Icon.reset}</IconButton>
        <button type="button" onClick={() => setPicker((o) => !o)} data-testid="env-button" aria-haspopup="dialog" aria-label={`${t.env.button}: ${env.name}`}
          className="ml-1 flex h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 lg:bg-slate-100 lg:px-4 lg:hover:bg-slate-200">
          {Icon.arena}<span className="hidden max-w-32 truncate lg:inline">{env.name}</span>
        </button>
        <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
        <SpeedControl value={ui.speed} actual={sim.ui.stats.actualSpeed} running={running} onChange={setSpeed} />
        <div className="flex-1" />
        {/* Phones: one button cycling follow → free → overview (the dock must fit 360 px). */}
        <button type="button" onClick={() => camera.setMode(camMode === 'follow' ? 'free' : camMode === 'free' ? 'overview' : 'follow')}
          className="flex h-9 items-center gap-0.5 rounded-full px-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50 sm:hidden" data-testid="camera-cycle" title={t.camera.tips[camMode]}
          aria-label={`${t.camera.label}: ${t.camera.modes[camMode]}`}>
          {Icon.globe}{t.camera.modes[camMode]}
        </button>
        <div className="mr-1 hidden rounded-full bg-slate-100 p-1 sm:flex" role="radiogroup" aria-label={t.camera.label} data-testid="camera-mode">
          {(['follow', 'free', 'overview'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={camMode === m} data-testid={`camera-${m}`} title={t.camera.tips[m]}
              onClick={() => camera.setMode(m)}
              className={`min-h-9 rounded-full px-4 text-xs font-bold ${camMode === m ? 'bg-sky-600 text-on-solid' : 'text-slate-500 hover:text-slate-800'}`}>
              {t.camera.modes[m]}
            </button>
          ))}
        </div>
        <span className="hidden sm:contents">
          <IconButton label={t.dock.save} onClick={() => void save()} testId="save">{Icon.save}</IconButton>
          <IconButton label={t.dock.load} onClick={() => fileInput.current?.click()} testId="load">{Icon.load}</IconButton>
        </span>
        {/* Phones: step / save / load live in a small menu so the dock fits 360 px. */}
        <div className="relative sm:hidden">
          <IconButton label={t.dock.more} onClick={() => setMoreOpen((o) => !o)} active={moreOpen} testId="dock-more">⋯</IconButton>
          {moreOpen && (
            <div className="absolute bottom-11 right-0 z-40 flex gap-1 rounded-full bg-slate-200 p-1" role="menu" data-testid="dock-more-menu">
              <IconButton label={t.dock.step} onClick={() => { setMoreOpen(false); step(); }} testId="step-m">{Icon.step}</IconButton>
              <IconButton label={t.dock.save} onClick={() => { setMoreOpen(false); void save(); }} testId="save-m">{Icon.save}</IconButton>
              <IconButton label={t.dock.load} onClick={() => { setMoreOpen(false); fileInput.current?.click(); }} testId="load-m">{Icon.load}</IconButton>
            </div>
          )}
        </div>
        <input ref={fileInput} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
        <IconButton label={t.dock.settings} onClick={() => setUi({ ...ui, settingsOpen: !ui.settingsOpen, rightOpen: narrow() && !ui.settingsOpen ? false : ui.rightOpen })} active={ui.settingsOpen} testId="toggle-settings">{Icon.settings}</IconButton>
        <IconButton label={t.dock.analysis} onClick={() => setUi({ ...ui, rightOpen: !ui.rightOpen, settingsOpen: narrow() && !ui.rightOpen ? false : ui.settingsOpen })} active={ui.rightOpen} testId="toggle-analysis">{Icon.chart}</IconButton>
      </footer>
    </div>
  );
}
