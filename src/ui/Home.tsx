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

const BASE = import.meta.env.BASE_URL;
interface Champions { seconds: number; games: number; stats: Record<ChampionId, { value: number; rival: number; rivalName: string }> }
/** Each champion brings its own arena and policy. */
const CHAMPIONS: { id: ChampionId; env: string; policy: string }[] = [
  { id: 'score', env: 'mixed', policy: 'apex' },
  { id: 'hunt', env: 'swarm', policy: 'apex-hunter' },
  { id: 'survive', env: 'cage', policy: 'apex-survivor' },
];
const arrow = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

/** The arena itself is the first picture: a real match of the chosen champion, next to the choice. */
function Hero({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  const [id, setId] = useState<ChampionId>('score');
  const c = CHAMPIONS.find((x) => x.id === id)!, text = t.home.champions[id];
  return (
    <section className="on-bar flex flex-col bg-bar text-paper lg:h-[calc(100dvh-3.5rem)] lg:min-h-[36rem] lg:flex-row">
      <div className="relative h-[40dvh] min-h-64 shrink-0 lg:order-2 lg:h-full lg:min-w-0 lg:flex-1">
        <LiveField src={`${BASE}clips/${id}.json`} name={text.name} />
      </div>
      <div className="flex w-full flex-col justify-center px-5 py-7 sm:px-10 lg:w-[30rem] lg:shrink-0 lg:py-10 xl:w-[34rem] xl:px-14">
        <h1 className="display text-[min(10.5vw,3.25rem)] xl:text-6xl">{t.home.title.map((l) => <span key={l} className="block">{l}</span>)}</h1>
        <div className="mt-6 grid grid-cols-3 gap-2 lg:mt-9" role="radiogroup" aria-label={t.home.championsLabel}>
          {CHAMPIONS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === id} onClick={() => setId(x.id)} data-testid={`champion-${x.id}`}
              className={`flex flex-col items-center gap-2 rounded-2xl px-2 pb-3 pt-4 text-[17px] font-bold ${x.id === id ? 'bg-paper text-[#14231b]' : 'bg-field text-paper hover:bg-field-2'}`}>
              <Face id={x.id} className="h-14 w-14 sm:h-18 sm:w-18" />
              {t.home.champions[x.id].name}
            </button>
          ))}
        </div>
        <p className="mt-4 text-[17px] leading-snug" aria-live="polite">{text.how}</p>
        <button type="button" onClick={() => launch({ mode: 'play', env: c.env, focus: c.policy })} data-testid="home-play" className="key mt-6 flex h-15 items-center justify-center gap-3 rounded-2xl text-xl font-extrabold">{t.home.play(text.name)}{arrow}</button>
        <button type="button" onClick={() => launch({ mode: 'watch', env: c.env, focus: c.policy })} data-testid="home-watch" className="mt-3 h-12 rounded-2xl text-[17px] font-bold hover:bg-field">{t.home.watch}</button>
      </div>
    </section>
  );
}

/** Where each champion stands today against the strongest classic search AI. */
function Standings() {
  const { data } = useJson<Champions>(`${BASE}data/champions.json`);
  if (!data) return null;
  return (
    <section className="mx-auto max-w-7xl px-5 pt-16 sm:px-10 lg:pt-24">
      <h2 className="display text-3xl text-slate-900 sm:text-4xl">{t.home.standingsTitle}</h2>
      <p className="mt-3 text-[17px] text-slate-600">{t.home.standingsText(data.games, data.seconds)}</p>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {CHAMPIONS.map(({ id }) => {
          const s = data.stats[id], c = t.home.champions[id], top = Math.max(s.value, s.rival), lead = s.value > s.rival;
          return (
            <li key={id} className="rounded-3xl bg-white p-6 lg:p-7">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3 text-xl font-extrabold text-slate-900"><Face id={id} size={44} />{c.name}</span>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${lead ? 'bg-bar text-paper' : 'bg-slate-200 text-slate-700'}`}>{lead ? t.home.first : t.home.chasing}</span>
              </div>
              <p className="mt-5 text-[15px] font-semibold text-slate-600">{c.metric}</p>
              <p className="display text-5xl tabular-nums text-slate-900 lg:text-6xl">{c.format(s.value)}</p>
              <div className="mt-5 space-y-2 text-sm font-semibold text-slate-700">
                {([[c.name, s.value, CHAMPION_COLOR[id]], [s.rivalName, s.rival, 'var(--color-slate-300)']] as const).map(([n, v, fill]) => (
                  <div key={n} className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-2"><span>{n}</span><span className="h-3 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${(100 * v) / top}%`, background: fill }} /></span><span className="text-right tabular-nums">{c.format(v)}</span></div>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Worm({ d, w, color, dark }: { d: string; w: number; color: string; dark: string }) {
  return (
    <g fill="none" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={dark} transform={`translate(0 ${w * 0.17})`} />
      <path d={d} stroke={color} />
    </g>
  );
}
function Head({ x, y, r, color, a = 0 }: { x: number; y: number; r: number; color: string; a?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <circle r={r} fill={color} />
      {[-1, 1].map((k) => <g key={k}><circle cx={r * 0.36} cy={k * r * 0.46} r={r * 0.38} fill="#fff" /><circle cx={r * 0.5} cy={k * r * 0.44} r={r * 0.2} fill="#14231b" /></g>)}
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
      <div className="mt-8 overflow-hidden rounded-3xl bg-bar text-paper">
        <svg ref={svg} viewBox="0 0 1000 560" className="block w-full cursor-crosshair touch-pan-y bg-field" role="application" aria-label={t.home.planAria} tabIndex={0}
          onPointerMove={move} onPointerDown={move} onKeyDown={key} style={{ '--focus': '#ffc93c' } as React.CSSProperties} data-testid="plan-demo">
          <path d={fan.deadPath} fill="none" stroke="#126b42" strokeWidth="3" strokeLinecap="round" />
          <path d={fan.safePath} fill="none" stroke="#7cc39e" strokeWidth="2" strokeLinecap="round" />
          {fan.bodies.map((b, i) => (
            <g key={i}><Worm d={wormPath(b)} w={48} color={['#ff9ac4', '#6fd0ff'][i]} dark={['#b85f86', '#3a8fbd'][i]} /><Head x={b[b.length - 1][0]} y={b[b.length - 1][1]} r={27} color={['#ff9ac4', '#6fd0ff'][i]} a={fan.facing[i]} /></g>
          ))}
          <path d={wormPath(fan.best)} fill="none" stroke="#ffc93c" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <Worm d="M-30 330C30 330 60 250 120 262 160 270 150 300 190 300" w={48} color="#ffffff" dark="#b9c7bf" /><Head x={190} y={300} r={27} color="#ffffff" />
          <circle cx={food[0]} cy={food[1] + 4} r="18" fill="#c98f0b" /><circle cx={food[0]} cy={food[1]} r="18" fill="#ffc93c" />
        </svg>
        <p className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-4 text-[17px] font-bold sm:px-7"><span>{t.home.planTry}</span><span className="tabular-nums" aria-live="polite">{t.home.planCount(fan.total, fan.dead)}</span></p>
      </div>
    </section>
  );
}

/** Picture tiles of all arenas, shared by the home page and the picker. */
export function ArenaTiles({ onPick, current, prefix = 'home-env' }: { onPick: (id: string) => void; current?: string; prefix?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
      {ENVIRONMENTS.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onPick(e.id)} data-testid={`${prefix}-${e.id}`} aria-pressed={current === undefined ? undefined : current === e.id} autoFocus={current === e.id}
            className={`flex h-full w-full flex-col overflow-hidden rounded-3xl text-left ${current === e.id ? 'bg-bar text-paper' : 'bg-white text-slate-900 hover:bg-slate-100'}`}>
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
      <Standings />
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
