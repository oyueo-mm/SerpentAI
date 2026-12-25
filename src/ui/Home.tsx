import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { t } from '../i18n';
import { QUALITY, autoLevel, deviceHints } from '../render/quality';
import { NIGHT_THEME } from '../render/themes';
import { useJson } from './charts';
import { ENVIRONMENTS } from './environments';
import { GameCanvas } from './GameCanvas';
import { planFan, wormPath, type Point } from './planDemo';
import { NO_DEBUG } from '../render/renderer';
import type { Launch } from './Arena';
import type { Mode } from './settings';
import { useSimulation } from './useSimulation';

const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The worm that divides the poster from the live match: its body is the border. */
function BorderWorm({ vertical }: { vertical: boolean }) {
  const body = vertical ? 'M120 1500C120 1400 60 1360 60 1250S180 1100 180 1000 60 850 60 740 180 600 180 480 70 360 70 260 120 150 120 110' : 'M1500 70C1400 70 1380 110 1290 110S1150 40 1050 40 900 110 800 110 660 40 560 40 420 112 320 112 190 76 130 76';
  const field = vertical ? `M-10 1500H120C120 1400 60 1360 60 1250S180 1100 180 1000 60 850 60 740 180 600 180 480 70 360 70 260 120 150 120 110L120 -10H-10Z` : 'M1500 200V70C1400 70 1380 110 1290 110S1150 40 1050 40 900 110 800 110 660 40 560 40 420 112 320 112 190 76 130 76H-10V200Z';
  const [hx, hy] = vertical ? [120, 104] : [124, 76];
  return (
    <svg viewBox={vertical ? '0 0 240 1500' : '0 0 1500 160'} preserveAspectRatio={vertical ? 'xMidYMin slice' : 'xMinYMid slice'} aria-hidden="true"
      className={vertical ? 'absolute inset-y-0 left-1/2 hidden h-full w-60 -translate-x-1/2 lg:block' : 'relative z-[1] -my-20 block h-40 w-full lg:hidden'}>
      <path d={field} fill="var(--color-sun)" />
      <path d={body} fill="none" stroke="#b52e15" strokeWidth="76" strokeLinecap="round" />
      <path d={body} fill="none" stroke="var(--color-tomato)" strokeWidth="66" strokeLinecap="round" />
      <path d={body} fill="none" stroke="var(--color-coral)" strokeWidth="66" strokeDasharray="22 38" className="crawl" />
      <circle cx={hx} cy={hy} r="42" fill="var(--color-tomato)" stroke="#b52e15" strokeWidth="5" />
      {[-1, 1].map((k) => (
        <g key={k} transform={vertical ? `translate(${hx + k * 19} ${hy - 12})` : `translate(${hx - 12} ${hy + k * 19})`}>
          <circle r="14" fill="#fff" /><circle cx={vertical ? 4 : -4} cy={vertical ? -4 : -2} r="7" fill="var(--color-leaf)" />
        </g>
      ))}
    </svg>
  );
}

/** A real match in the hero, played by the real AIs in the visitor's browser. */
function LiveMatch() {
  const sim = useSimulation();
  const [quality] = useState(() => QUALITY[autoLevel(deviceHints())]);
  const [still] = useState(calm);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sim.api.init({ seed: 12, agents: ['apex', 'greedy', 'greedy', 'greedy', 'hybrid', 'hybrid', 'aggressive', 'aggressive', 'survival', 'random', 'random'].map((policy, i) => ({ policy, label: i ? policy : 'Apex', skin: i })), rules: { worldSize: 2600, foodTarget: 1500 }, decisionInterval: 3, respawn: true, respawnDelay: 2 }, [], 0, !still);
    if (still) { sim.api.step(240); return; }
    // Nobody is watching: no reason to spend their battery.
    const io = new IntersectionObserver(([e]) => sim.api.setRunning(e.isIntersecting && !document.hidden));
    io.observe(box.current!);
    return () => io.disconnect();
  }, [sim.api, still]);
  const me = sim.ui.leaders.find((r) => r.id === 0), rank = sim.ui.leaders.findIndex((r) => r.id === 0) + 1;
  return (
    <div ref={box} className="absolute inset-0 bg-leaf" data-testid="live-match">
      <GameCanvas frame={sim.frame} prevFrame={sim.prevFrame} frameAt={sim.frameAt} tickInterval={sim.tickInterval} debug={NO_DEBUG} labels={false} hud={false} smooth inspectId={0} theme={NIGHT_THEME} quality={quality} testId="live-canvas" />
      {me && (
        <p className="pointer-events-none absolute bottom-24 right-4 rounded-full bg-cream px-4 py-2 text-sm font-semibold text-leaf lg:bottom-6 lg:right-6">
          {t.home.live(rank, me.alive ? Math.round(me.length) : 0)}
        </p>
      )}
    </div>
  );
}

const btn = 'inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-bold transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0';

function Hero({ go }: { go: (m: Mode) => void }) {
  return (
    <section className="relative flex flex-col-reverse bg-sun text-leaf lg:block lg:h-[max(38rem,calc(100dvh-3.5rem))]">
      <div className="relative z-10 flex flex-col justify-center px-5 pb-14 pt-24 sm:px-10 lg:h-full lg:w-[calc(50%-5rem)] lg:pl-[max(2.5rem,calc(50vw-40rem))] lg:pr-6 lg:pt-0 xl:pr-10">
        <h1 className="display text-[min(11.4vw,5rem)] lg:text-[clamp(3.6rem,6.4vw,6.25rem)]">{t.home.title.map((l) => <span key={l[0]} className="block">{l.map((w) => <span key={w} className="lg:block">{w} </span>)}</span>)}</h1>
        <p className="mt-5 max-w-md text-lg font-medium leading-relaxed">{t.home.lead}</p>
        <div className="mt-8 flex flex-wrap gap-3" style={{ '--focus': 'var(--color-leaf)' } as React.CSSProperties}>
          <button type="button" onClick={() => go('play')} data-testid="home-play" className={`${btn} bg-leaf text-cream`}>{t.home.play}</button>
          <button type="button" onClick={() => go('watch')} data-testid="home-watch" className={`${btn} border-2 border-leaf text-leaf`}>{t.home.watch}</button>
        </div>
      </div>
      <BorderWorm vertical={false} />
      <div className="relative h-[40dvh] min-h-64 lg:absolute lg:inset-y-0 lg:left-[calc(50%-7.5rem)] lg:right-0 lg:h-auto"><LiveMatch /></div>
      <BorderWorm vertical />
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
const LEAF = '#17332a', CREAM = '#fff4d6';
const ART: Record<'score' | 'hunt' | 'survive', ReactNode> = {
  // Long body, trail of food in front of the mouth.
  score: (
    <>
      <Worm d="M-20 60H290a40 40 0 0 1 0 80H70a40 40 0 0 0 0 80H262" w={46} color={LEAF} band="#24503f" />
      <g className="nibble"><Head x={266} y={220} r={29} color={LEAF} /></g>
      {[322, 352, 380].map((x, i) => <circle key={x} cx={x} cy={220} r={[10, 8, 6][i]} fill={CREAM} />)}
      {[[40, 100], [330, 60], [150, 268], [352, 130]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={7} fill={CREAM} />)}
    </>
  ),
  // The hunter has closed its body around a smaller worm.
  hunt: (
    <>
      <Worm d="M60 320C58 250 60 200 70 150 84 70 140 36 210 36 300 36 340 90 340 150 340 220 290 250 230 250 180 250 140 230 118 196" w={42} color={LEAF} band="#24503f" />
      <Head x={118} y={196} r={27} color={LEAF} a={-122} />
      <Worm d="M172 172C168 140 190 122 208 134S228 158 236 134" w={20} color={CREAM} band="#f0d9a0" />
      <Head x={237} y={130} r={13} color={CREAM} a={-70} />
    </>
  ),
  // The closed ring: outsiders bounce off, the middle stays empty.
  survive: (
    <>
      <g className="spin-ring" style={{ transformOrigin: '200px 145px' }}>
        <circle cx="200" cy="145" r="84" fill="none" stroke={LEAF} strokeWidth="46" />
        <circle cx="200" cy="145" r="84" fill="none" stroke="#24503f" strokeWidth="46" strokeDasharray="17.6 26.38" />
        <Head x={284} y={145} r={29} color={LEAF} a={90} />
      </g>
      <Worm d="M-10 60C30 40 40 90 74 84" w={20} color={CREAM} band="#f0d9a0" /><Head x={76} y={84} r={13} color={CREAM} a={14} />
      <Worm d="M410 246C370 262 358 214 326 220" w={20} color={CREAM} band="#f0d9a0" /><Head x={325} y={220} r={13} color={CREAM} a={190} />
    </>
  ),
};

interface Champions { seconds: number; games: number; environments: number; stats: Record<'score' | 'hunt' | 'survive', { value: number; rival: number; rivalName: string }> }
const CHAMPIONS = [
  { id: 'score', bg: 'bg-peach', launch: { env: 'mixed', focus: 'apex' } },
  { id: 'hunt', bg: 'bg-coral', launch: { env: 'swarm', focus: 'apex-hunter' } },
  { id: 'survive', bg: 'bg-mint', launch: { env: 'cage', focus: 'apex-survivor' } },
] as const;

function ChampionPanels({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  const { data } = useJson<Champions>(`${import.meta.env.BASE_URL}data/champions.json`);
  return (
    <section className="grid text-leaf lg:grid-cols-3" aria-label={t.home.championsLabel} style={{ '--focus': 'var(--color-leaf)' } as React.CSSProperties}>
      {CHAMPIONS.map((c) => {
        const text = t.home.champions[c.id], s = data?.stats[c.id];
        return (
          <article key={c.id} className={`flex flex-col overflow-hidden ${c.bg}`}>
            <svg viewBox="0 0 400 290" className="w-full" aria-hidden="true">{ART[c.id]}</svg>
            <div className="flex flex-1 flex-col px-6 pb-10 pt-6 sm:px-10 lg:px-8 xl:px-10">
              <h2 className="display text-5xl xl:text-6xl">{text.name}</h2>
              <p className="mt-2 text-lg font-bold">{text.goal}</p>
              <p className="mt-3 max-w-md leading-relaxed">{text.how}</p>
              {s && <p className="mt-5"><span className="display text-5xl tabular-nums">{text.fmt(s.value)}</span><span className="ml-3 text-sm font-semibold">{text.versus(s.rivalName, text.fmt(s.rival))}</span></p>}
              <div className="mt-auto pt-6"><button type="button" onClick={() => launch({ mode: 'watch', ...c.launch })} data-testid={`champion-${c.id}`} className={`${btn} bg-leaf text-cream`}>{t.home.watchThis}</button></div>
            </div>
          </article>
        );
      })}
    </section>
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
    <section className="bg-moss text-cream">
      <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 py-16 sm:px-10 lg:grid-cols-[minmax(0,24rem)_1fr] lg:py-24">
        <div>
          <h2 className="display text-4xl sm:text-5xl">{t.home.planTitle}</h2>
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

function Arenas({ launch }: { launch: (l: Omit<Launch, 'at'>) => void }) {
  return (
    <section className="bg-cream py-16 text-leaf lg:py-24" style={{ '--focus': 'var(--color-tomato)' } as React.CSSProperties}>
      <div className="mx-auto max-w-7xl px-5 sm:px-10">
        <h2 className="display max-w-2xl text-4xl sm:text-5xl">{t.home.arenasTitle}</h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed">{t.home.arenasText}</p>
        <ul className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {ENVIRONMENTS.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => launch({ mode: 'play', env: e.id })} className="env-card group flex w-full items-center gap-4 border-t-2 border-leaf/15 py-4 text-left">
                <svg viewBox="-10 0 200 64" className="h-12 w-28 shrink-0" aria-hidden="true">
                  <path className="env-snake" pathLength="100" d="M10 42C40 5 60 5 85 32S135 58 168 26" fill="none" stroke={e.colors[0]} strokeWidth="24" strokeLinecap="round" />
                  <circle cx="164" cy="19" r="6.5" fill="#fff" /><circle cx="177" cy="31" r="6.5" fill="#fff" /><circle cx="166.500" cy="17.500" r="3" fill={LEAF} /><circle cx="179.500" cy="29.500" r="3" fill={LEAF} />
                </svg>
                <span><span className="block text-lg font-bold group-hover:underline">{e.name}</span><span className="block text-sm leading-snug text-leaf/75">{e.desc}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function LabDoor({ go }: { go: (m: Mode) => void }) {
  const { data } = useJson<{ log: { games: number }[]; rows: unknown[] }>(`${import.meta.env.BASE_URL}data/evolution.json`);
  const games = data?.log.reduce((a, g) => a + g.games, 0);
  return (
    <section className="bg-[#cf3a1f] text-cream" style={{ '--focus': 'var(--color-cream)' } as React.CSSProperties}>
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-10 lg:grid-cols-2 lg:items-end lg:py-24">
        <h2 className="display text-5xl sm:text-6xl lg:text-7xl">{t.home.proofTitle}</h2>
        <div className="text-lg font-medium leading-relaxed">
          <p>{t.home.proofText(games)}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => go('evolution')} className={`${btn} bg-cream text-leaf`}>{t.home.openLab}</button>
            <a href="https://github.com/oyueo-mm/SerpentAI" target="_blank" rel="noreferrer" className={`${btn} border-2 border-cream`}>{t.home.source}</a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Home({ go, launch }: { go: (m: Mode) => void; launch: (l: Omit<Launch, 'at'>) => void }) {
  return (
    <div className="h-full overflow-y-auto overflow-x-hidden bg-leaf" data-testid="home">
      <Hero go={go} />
      <ChampionPanels launch={launch} />
      <PlanDemo />
      <Arenas launch={launch} />
      <LabDoor go={go} />
    </div>
  );
}
