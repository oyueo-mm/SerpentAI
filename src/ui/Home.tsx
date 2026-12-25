import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../i18n';
import type { Launch } from './Arena';
import { useJson } from './charts';
import { ENVIRONMENTS } from './environments';
import { CHAMPION_COLOR, Face, type ChampionId } from './Face';
import { LevelDots } from './kit';
import { LiveField } from './LiveField';
import { planFan, wormPath, type Point } from './planDemo';
import type { Mode } from './settings';
import { WormTitle } from './WormTitle';

const BASE = import.meta.env.BASE_URL;
interface ChampionData { seconds: number; games: number; stats: Record<ChampionId, { value: number; rival: number; rivalName: string }> }
/** Each champion brings its own arena and policy. */
const CHAMPIONS: { id: ChampionId; env: string; policy: string }[] = [
  { id: 'score', env: 'mixed', policy: 'apex' },
  { id: 'hunt', env: 'swarm', policy: 'apex-hunter' },
  { id: 'survive', env: 'cage', policy: 'apex-survivor' },
];
const arrow = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

/** Berries, daisies and tufts around the name: [kind, x %, y %, size]. */
const MEADOW: ['berry' | 'gold' | 'daisy' | 'tuft', number, number, number][] = [
  ['tuft', 5, 14, 40], ['berry', 12, 8, 26], ['daisy', 86, 9, 40], ['tuft', 80, 6, 34], ['gold', 71, 10, 22], ['daisy', 33, 7, 32], ['tuft', 47, 11, 36],
  ['daisy', 6, 70, 44], ['tuft', 16, 82, 44], ['berry', 23, 71, 24], ['gold', 10, 91, 26], ['tuft', 30, 93, 34], ['berry', 90, 64, 28], ['tuft', 85, 79, 46], ['daisy', 79, 90, 38], ['gold', 75, 73, 22], ['tuft', 67, 95, 34], ['berry', 97, 92, 22],
];
function Meadow() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {MEADOW.map(([kind, x, y, size], i) => (
        <svg key={i} viewBox="-20 -20 40 40" width={size} height={size} className={`absolute overflow-visible ${i % 2 ? 'max-sm:hidden' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
          {kind === 'tuft' ? <path d="M-8 14-15-4M0 14V-12M8 14 15-4" stroke="#6bbb55" strokeWidth="6" strokeLinecap="round" fill="none" />
            : kind === 'daisy' ? <g stroke="#14231b" strokeWidth="3">{[0, 72, 144, 216, 288].map((r) => <circle key={r} cy="-10" r="7.5" fill="#fff" transform={`rotate(${r})`} />)}<circle r="6" fill="#ffc93c" /></g>
              : <g stroke="#14231b" strokeWidth="3.5"><circle cy="2" r="15" fill="#14231b" /><circle r="15" fill={kind === 'berry' ? '#ff6242' : '#ffc93c'} /></g>}
        </svg>
      ))}
    </div>
  );
}

/** One picture, one sentence, one key. */
function Hero({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  return (
    <section className="on-field relative flex min-h-[30rem] flex-col items-center justify-center bg-field px-4 pb-10 pt-4 text-center" style={{ height: 'calc(100dvh - 8.5rem)' }}>
      <Meadow />
      <h1 className="relative flex flex-col items-center">
        <span className="sr-only">SerpentAI: </span>
        <WormTitle />
        <span className="display mt-7 text-[min(7vw,2.75rem)] sm:mt-10">{t.home.title}</span>
      </h1>
      <button type="button" onClick={() => launch({ mode: 'play', env: 'mixed', focus: 'apex' })} data-testid="hero-play" className="key relative mt-7 flex h-17 items-center justify-center gap-3 rounded-3xl px-12 text-2xl font-extrabold sm:mt-9 sm:px-16">{t.home.start}{arrow}</button>
    </section>
  );
}

/** The three champions: pick one and its colour takes the stage, with a real match of its own and its standing. */
function Champions({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  const [id, setId] = useState<ChampionId>('score');
  const { data } = useJson<ChampionData>(`${BASE}data/champions.json`);
  const c = CHAMPIONS.find((x) => x.id === id)!, text = t.home.champions[id], s = data?.stats[id];
  return (
    <section className="on-field border-y-3 border-ink transition-colors duration-300" style={{ background: CHAMPION_COLOR[id] }}>
      <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-7 px-4 pb-14 pt-6 sm:px-10 lg:grid-cols-[26rem_1fr] lg:pb-20">
        <div className="flex justify-center gap-4 sm:gap-8 lg:col-span-2" role="radiogroup" aria-label={t.home.championsLabel}>
          {CHAMPIONS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === id} onClick={() => setId(x.id)} data-testid={`champion-${x.id}`}
              className={`flex flex-col items-center rounded-3xl border-3 px-4 pb-2 pt-3 text-lg font-extrabold transition-transform sm:px-7 ${x.id === id ? 'border-ink bg-paper' : 'border-transparent hover:-translate-y-1'}`}>
              <Face id={x.id} className="h-16 w-16 sm:h-20 sm:w-20" />
              <span className="mt-1.5">{t.home.champions[x.id].name}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col justify-center">
          <h2 className="display text-4xl sm:text-5xl" aria-live="polite">{text.title.map((l) => <span key={l} className="block">{l}</span>)}</h2>
          <p className="mt-4 text-lg font-semibold leading-snug">{text.how}</p>
          {s && data && (
            <div className="mt-7">
              <p className="text-[17px] font-bold">{text.metric}</p>
              {([[text.name, s.value, true], [s.rivalName, s.rival, false]] as const).map(([n, v, own]) => (
                <div key={n} className="mt-2 grid grid-cols-[3.75rem_1fr] items-center gap-3 font-bold"><span>{n}</span>
                  <span className="flex items-center gap-3"><span className={`h-8 rounded-full border-3 border-ink ${own ? 'bg-ink' : 'bg-paper/50'}`} style={{ width: `${(70 * v) / Math.max(s.value, s.rival)}%` }} /><span className={own ? 'display text-3xl tabular-nums' : 'text-lg tabular-nums'}>{text.format(v)}</span></span></div>
              ))}
              <p className="mt-3 text-[15px] font-medium leading-snug">{t.home.standingsText(data.games, data.seconds)}</p>
            </div>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => launch({ mode: 'play', env: c.env, focus: c.policy })} data-testid="home-play" className="key-ink flex h-15 flex-1 items-center justify-center whitespace-nowrap rounded-2xl px-6 text-lg font-extrabold">{t.home.play(text.name)}</button>
            <button type="button" onClick={() => launch({ mode: 'watch', env: c.env, focus: c.policy })} data-testid="home-watch" className="h-15 whitespace-nowrap rounded-2xl px-5 text-lg font-extrabold underline decoration-3 underline-offset-6 hover:no-underline">{t.home.watch}</button>
          </div>
        </div>
        <div className="drawn relative h-[24rem] overflow-hidden rounded-[2rem] lg:h-[36rem]">
          <LiveField src={`${BASE}clips/${id}.json`} name={text.name} />
        </div>
      </div>
    </section>
  );
}

function Worm({ d, w, color, dark }: { d: string; w: number; color: string; dark: string }) {
  return (
    <g fill="none" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke="#14231b" strokeWidth={w + 8} transform={`translate(0 ${w * 0.17})`} /><path d={d} stroke="#14231b" strokeWidth={w + 8} />
      <path d={d} stroke={dark} transform={`translate(0 ${w * 0.17})`} />
      <path d={d} stroke={color} />
    </g>
  );
}
function Head({ x, y, r, color, a = 0 }: { x: number; y: number; r: number; color: string; a?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <circle r={r} fill={color} />
      {[-1, 1].map((k) => <g key={k}><circle cx={r * 0.38} cy={k * r * 0.48} r={r * 0.44} fill="#fff" stroke="#14231b" strokeWidth="3.5" /><circle cx={r * 0.54} cy={k * r * 0.46} r={r * 0.23} fill="#14231b" /></g>)}
    </g>
  );
}
/** Playable picture of the search: move the food, and every possible path is tried again. */
function PlanDemo() {
  const [food, setFood] = useState<Point>([760, 150]);
  const svg = useRef<SVGSVGElement>(null);
  const fan = useMemo(() => planFan(food), [food]);
  const clamp = (x: number, y: number): Point => [Math.max(20, Math.min(980, x)), Math.max(20, Math.min(540, y))];
  const move = (e: PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    setFood(clamp(p.x, p.y));
  };
  const key = (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] } as Record<string, Point>)[e.key];
    if (d) { e.preventDefault(); setFood(([x, y]) => clamp(x + d[0], y + d[1])); }
  };
  return (
    <section className="mx-auto max-w-7xl px-5 pt-16 sm:px-10 lg:pt-24">
      <h2 className="display text-3xl text-slate-900 sm:text-4xl">{t.home.planTitle}</h2>
      <p className="mt-3 text-[17px] text-slate-600">{t.home.planText}</p>
      <div className="drawn drawn-page mt-8 overflow-hidden rounded-[2rem] bg-bar text-paper">
        <svg ref={svg} viewBox="0 0 1000 560" className="block w-full cursor-crosshair touch-pan-y bg-field" role="application" aria-label={t.home.planAria} tabIndex={0}
          onPointerMove={move} onPointerDown={move} onKeyDown={key} style={{ '--focus': '#14231b' } as React.CSSProperties} data-testid="plan-demo">
          <path d={fan.deadPath} fill="none" stroke="#6bbb55" strokeWidth="3" strokeLinecap="round" />
          <path d={fan.safePath} fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
          {fan.bodies.map((b, i) => (
            <g key={i}><Worm d={wormPath(b)} w={48} color={['#ff9ac4', '#6fd0ff'][i]} dark={['#b85f86', '#3a8fbd'][i]} /><Head x={b[b.length - 1][0]} y={b[b.length - 1][1]} r={27} color={['#ff9ac4', '#6fd0ff'][i]} a={fan.facing[i]} /></g>
          ))}
          <path d={wormPath(fan.best)} fill="none" stroke="#14231b" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
          <path d={wormPath(fan.best)} fill="none" stroke="#ffc93c" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <Worm d="M-30 330C30 330 60 250 120 262 160 270 150 300 190 300" w={48} color="#ffffff" dark="#b9c7bf" /><Head x={190} y={300} r={27} color="#ffffff" />
          <g stroke="#14231b" strokeWidth="4"><circle cx={food[0]} cy={food[1] + 5} r="20" fill="#14231b" /><circle cx={food[0]} cy={food[1]} r="20" fill="#ff6242" /></g>
        </svg>
        <p className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-4 text-[17px] font-bold sm:px-7"><span>{t.home.planTry}</span><span className="tabular-nums" aria-live="polite">{t.home.planCount(fan.total, fan.dead)}</span></p>
      </div>
    </section>
  );
}

/** Picture tiles of all arenas, shared by the home page and the picker. */
export function ArenaTiles({ onPick, current, prefix = 'home-env' }: { onPick: (id: string) => void; current?: string; prefix?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-5 sm:gap-y-7 lg:grid-cols-3">
      {ENVIRONMENTS.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onPick(e.id)} data-testid={`${prefix}-${e.id}`} aria-pressed={current === undefined ? undefined : current === e.id} autoFocus={current === e.id}
            className={`flex h-full w-full flex-col drawn drawn-page overflow-hidden rounded-[1.75rem] text-left transition-transform hover:-translate-y-1 ${current === e.id ? 'bg-key text-ink' : 'bg-white text-slate-900'}`}>
            <img src={`${BASE}art/arena-${e.id}.webp`} alt="" width={720} height={400} loading="lazy" className="aspect-[9/5] w-full bg-field object-cover" />
            <span className="block flex-1 px-4 py-3 sm:px-5 sm:py-4">
              <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><span className="text-lg font-extrabold sm:text-xl">{e.name}</span><LevelDots level={e.level} /></span>
              <span className={`mt-1 hidden text-[15px] leading-snug sm:block ${current === e.id ? '' : 'text-slate-600'}`}>{e.desc}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Home({ go, launch }: { go: (m: Mode) => void; launch: (l: Omit<Launch, 'at'>) => void }) {
  return (
    <div className="h-full overflow-y-auto overflow-x-hidden bg-slate-50" data-testid="home">
      <Hero launch={launch} />
      <Champions launch={launch} />
      <PlanDemo />
      <section className="mx-auto max-w-7xl px-5 pt-16 sm:px-10 lg:pt-24">
        <h2 className="display mb-8 text-3xl text-slate-900 sm:text-4xl">{t.home.arenasTitle}</h2>
        <ArenaTiles onPick={(env) => launch({ mode: 'play', env })} />
      </section>
      <footer className="mx-auto flex max-w-7xl flex-wrap gap-2 px-5 py-14 text-[17px] font-bold text-slate-900 sm:px-10">
        <button type="button" onClick={() => go('evolution')} data-testid="home-lab" className="flex h-12 items-center rounded-2xl bg-slate-200 px-5 hover:bg-slate-300">{t.home.openLab}</button>
        <a href="https://github.com/oyueo-mm/SerpentAI" target="_blank" rel="noreferrer" className="flex h-12 items-center rounded-2xl bg-slate-200 px-5 hover:bg-slate-300">{t.home.source}</a>
      </footer>
    </div>
  );
}
