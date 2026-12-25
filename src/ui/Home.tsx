import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../i18n';
import type { Launch } from './Arena';
import { useJson } from './charts';
import { ENVIRONMENTS } from './environments';
import { LevelDots } from './kit';
import { planFan, wormPath, type Point } from './planDemo';
import type { Mode } from './settings';

const ART = `${import.meta.env.BASE_URL}art/`;
export type ChampionId = 'score' | 'hunt' | 'survive';
interface Champions { stats: Partial<Record<ChampionId, { value: number; rival: number; rivalName: string }>> }
/** Each champion brings its own ground colour, arena and policy. */
const CHAMPIONS: { id: ChampionId; ground: string; env: string; policy: string }[] = [
  { id: 'score', ground: '#1b5c43', env: 'mixed', policy: 'apex' },
  { id: 'hunt', ground: '#22387d', env: 'swarm', policy: 'apex-hunter' },
  { id: 'survive', ground: '#5a2f73', env: 'cage', policy: 'apex-survivor' },
];
const arrow = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

function Hero({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  const [id, setId] = useState<ChampionId>('score');
  const { data } = useJson<Champions>(`${import.meta.env.BASE_URL}data/champions.json`);
  const c = CHAMPIONS.find((x) => x.id === id)!, text = t.home.champions[id], s = data?.stats[id];
  useEffect(() => { document.documentElement.style.setProperty('--ground', c.ground); }, [c.ground]);
  return (
    <section className="ground relative flex flex-col overflow-hidden text-paper lg:min-h-[calc(100dvh-3.5rem)] lg:flex-row lg:items-center" style={{ '--focus': '#ffc93c' } as React.CSSProperties}>
      <div className="relative -mb-6 aspect-[4/3] max-h-[42dvh] w-full shrink-0 self-center sm:max-h-[46dvh] lg:order-2 lg:mb-0 lg:max-h-none lg:w-[56%]">
        {CHAMPIONS.map((x) => (
          <img key={x.id} src={`${ART}${x.id}.webp`} alt={x.id === id ? t.home.champions[x.id].alt : ''} aria-hidden={x.id !== id} width={1400} height={1050} fetchPriority={x.id === 'score' ? 'high' : 'low'}
            className={`champion absolute inset-0 h-full w-full object-contain ${x.id === id ? 'champion-on' : ''}`} />
        ))}
      </div>
      <div className="relative z-10 w-full px-5 pb-10 sm:px-10 lg:order-1 lg:w-[44%] lg:pb-16 lg:pl-[max(2.5rem,calc(50vw-40rem))] lg:pr-0">
        <h1 className="display text-[min(10.5vw,3.5rem)] lg:text-[clamp(3rem,4.6vw,4.5rem)]">{t.home.title.map((l) => <span key={l} className="block">{l}</span>)}</h1>
        <div className="mt-6 grid max-w-lg grid-cols-3 gap-2 lg:mt-8" role="radiogroup" aria-label={t.home.championsLabel}>
          {CHAMPIONS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === id} onClick={() => setId(x.id)} data-testid={`champion-${x.id}`}
              className={`flex flex-col items-center rounded-2xl px-2 pb-3 pt-2 font-bold transition-colors ${x.id === id ? 'bg-paper text-[#17332a]' : 'bg-black/20 text-paper hover:bg-black/30'}`}>
              <img src={`${ART}face-${x.id}.webp`} alt="" width={300} height={300} className="h-18 w-18 object-contain sm:h-22 sm:w-22" />
              {t.home.champions[x.id].name}
            </button>
          ))}
        </div>
        <p className="mt-4 min-h-12 max-w-lg text-[17px] leading-snug" aria-live="polite">
          {text.how}{s && <span className="mt-1 block font-bold text-[#ffd35c]">{text.stat(s.value, s.rivalName, s.rival)}</span>}
        </p>
        <div className="mt-4 flex max-w-lg flex-col gap-2">
          <button type="button" onClick={() => launch({ mode: 'play', env: c.env, focus: c.policy })} data-testid="home-play" className="key flex h-15 items-center justify-center gap-3 rounded-2xl text-xl font-extrabold">{t.home.play(text.name)}{arrow}</button>
          <button type="button" onClick={() => launch({ mode: 'watch', env: c.env, focus: c.policy })} data-testid="home-watch" className="h-12 rounded-2xl text-[17px] font-bold hover:bg-black/20">{t.home.watch}</button>
        </div>
      </div>
    </section>
  );
}
/** Body stroke with crawling bands; `d` runs from the tail to the head. */
function Worm({ d, w, color, band, slow }: { d: string; w: number; color: string; band: string; slow?: boolean }) {
  return (
    <>
      <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={band} strokeWidth={w} strokeDasharray={`${w * 0.35} ${w * 0.65}`} className={slow ? 'crawl-slow' : 'crawl'} style={{ '--band': w } as React.CSSProperties} />
    </>
  );
}
function Head({ x, y, r, color, a = 0 }: { x: number; y: number; r: number; color: string; a?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <circle r={r} fill={color} />
      {[-1, 1].map((k) => <g key={k}><circle cx={r * 0.32} cy={k * r * 0.46} r={r * 0.36} fill="#fff" /><circle cx={r * 0.46} cy={k * r * 0.46} r={r * 0.18} fill="#17332a" /></g>)}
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
    <section className="bg-[#1b5c43] text-paper">
      <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 py-16 sm:px-10 lg:grid-cols-[minmax(0,24rem)_1fr] lg:py-20">
        <div>
          <h2 className="display text-3xl sm:text-4xl">{t.home.planTitle}</h2>
          <p className="mt-5 text-lg leading-relaxed">{t.home.planText}</p>
          <p className="mt-6 font-semibold text-sun">{t.home.planTry}</p>
          <p className="mt-2 tabular-nums" aria-live="polite">{t.home.planCount(fan.total, fan.dead)}</p>
        </div>
        <svg ref={svg} viewBox="0 0 1000 560" className="w-full cursor-crosshair touch-pan-y rounded-3xl bg-leaf" role="application" aria-label={t.home.planAria} tabIndex={0}
          onPointerMove={move} onPointerDown={move} onKeyDown={key} style={{ '--focus': 'var(--color-sun)' } as React.CSSProperties} data-testid="plan-demo">
          <path d={fan.deadPath} fill="none" stroke="#ff7a5c" strokeWidth="1.5" opacity=".55" />
          <path d={fan.safePath} fill="none" stroke="#8ddcae" strokeWidth="1.5" opacity=".6" />
          {fan.bodies.map((b, i) => (
            <g key={i}><Worm d={wormPath(b)} w={44} color={['#ff9ec7', '#6cc7f5'][i]} band={['#f584b4', '#4fb3e6'][i]} slow /><Head x={b[b.length - 1][0]} y={b[b.length - 1][1]} r={27} color={['#ff9ec7', '#6cc7f5'][i]} a={fan.facing[i]} /></g>
          ))}
          <path d={wormPath(fan.best)} fill="none" stroke="#ffc83d" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <Worm d="M-30 330C30 330 60 250 120 262 160 270 150 300 190 300" w={44} color="#e8452a" band="#ff7a5c" /><Head x={190} y={300} r={27} color="#e8452a" />
          <circle cx={food[0]} cy={food[1]} r="16" fill="#fff4d6" /><circle cx={food[0]} cy={food[1]} r="27" fill="none" stroke="#fff4d6" strokeWidth="3" strokeDasharray="6 8" />
        </svg>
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
            className={`env-card group flex h-full w-full flex-col overflow-hidden rounded-3xl text-left text-paper ${current === e.id ? 'ring-4 ring-[#ffc93c]' : ''}`} style={{ background: e.ground }}>
            <img src={`${ART}arena-${e.id}.webp`} alt="" width={720} height={480} loading="lazy" className="aspect-[3/2] w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />
            <span className="block flex-1 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
              <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><span className="text-lg font-extrabold sm:text-xl">{e.name}</span><LevelDots level={e.level} /></span>
              <span className="mt-1 hidden text-[15px] leading-snug sm:block">{e.desc}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Home({ go, launch }: { go: (m: Mode) => void; launch: (l: Omit<Launch, 'at'>) => void }) {
  return (
    <div className="ground h-full overflow-y-auto overflow-x-hidden" data-testid="home">
      <Hero launch={launch} />
      <section className="bg-slate-50 px-5 py-14 sm:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl">
          <h2 className="display mb-6 text-3xl text-slate-900 sm:text-4xl">{t.home.arenasTitle}</h2>
          <ArenaTiles onPick={(env) => launch({ mode: 'play', env })} />
        </div>
      </section>
      <PlanDemo />
      <nav className="grid gap-3 bg-slate-50 px-5 py-10 sm:grid-cols-2 sm:px-10 lg:px-[max(2.5rem,calc(50vw-40rem))]" aria-label={t.home.more}>
        <button type="button" onClick={() => go('evolution')} data-testid="home-lab" className="rounded-3xl bg-white p-6 text-left hover:bg-slate-100"><span className="block text-xl font-extrabold text-slate-900">{t.home.openLab}</span><span className="mt-1 block text-slate-600">{t.home.labText}</span></button>
        <a href="https://github.com/oyueo-mm/SerpentAI" target="_blank" rel="noreferrer" className="rounded-3xl bg-white p-6 hover:bg-slate-100"><span className="block text-xl font-extrabold text-slate-900">{t.home.source}</span><span className="mt-1 block text-slate-600">{t.home.sourceText}</span></a>
      </nav>
    </div>
  );
}
