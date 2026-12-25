/** The champions as plain shapes, the same faces the worms wear in the arena. */
export type ChampionId = 'score' | 'hunt' | 'survive';
export const CHAMPION_COLOR: Record<ChampionId, string> = { score: '#ffc93c', hunt: '#ff6242', survive: '#6fd0ff' };
const DARK: Record<ChampionId, string> = { score: '#c98f0b', hunt: '#b23a20', survive: '#3a8fbd' };
const INK = '#14231b';

export function Face({ id, size, className }: { id: ChampionId; size?: number; className?: string }) {
  const c = CHAMPION_COLOR[id], d = DARK[id];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="50" cy="59" r="37" fill={d} />
      {id === 'score' && <path d="M24 32 18 6l17 12L50 1l15 17L82 6l-6 26z" fill="#e5482d" />}
      <circle cx="50" cy="53" r="37" fill={c} />
      {[-1, 1].map((k) => (
        <g key={k}>
          <circle cx={50 + k * 15} cy="50" r="12.5" fill="#fff" />
          <circle cx={50 + k * 13} cy="52" r="6.5" fill={INK} />
          {id === 'survive' && <path d={`M${50 + k * 15 - 13.5} 51a13.5 13.5 0 0 1 27 0z`} fill={d} />}
        </g>
      ))}
      {id === 'hunt' && <path d="M29 33 46 44M71 33 54 44" stroke="#5a130a" strokeWidth="7" strokeLinecap="round" />}
      {id === 'score' && <path d="M39 70q11 10 22 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />}
      {id === 'survive' && <path d="M43 72q7 5 14 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />}
      {id === 'hunt' && <><path d="M37 72q13-8 26 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" /><path d="M42 69.500l3.500 8 3.500-9.500z" fill="#fff" /></>}
    </svg>
  );
}
