/** The champions as plain shapes, the same faces the worms wear in the arena. */
export type ChampionId = 'score' | 'hunt' | 'survive';
export const CHAMPION_COLOR: Record<ChampionId, string> = { score: '#ffc93c', hunt: '#ff6242', survive: '#6fd0ff' };
const DARK: Record<ChampionId, string> = { score: '#c98f0b', hunt: '#b23a20', survive: '#3a8fbd' };
const INK = '#14231b';

export function Face({ id, size, className }: { id: ChampionId; size?: number; className?: string }) {
  const c = CHAMPION_COLOR[id], d = DARK[id];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="50" cy="58" r="40" fill={INK} /><circle cx="50" cy="54" r="40" fill={INK} />
      {id === 'score' && <path d="M24 32 20 8l16 11L50 4l14 15L80 8l-4 24z" fill="#e5482d" stroke={INK} strokeWidth="5" strokeLinejoin="round" />}
      <circle cx="50" cy="58" r="35.5" fill={d} />
      <circle cx="50" cy="53" r="35.5" fill={c} />
      {[-1, 1].map((k) => (
        <g key={k}>
          <circle cx={50 + k * 14.5} cy="50" r="13" fill="#fff" stroke={INK} strokeWidth="3.5" />
          <circle cx={50 + k * 13} cy="52" r="6.5" fill={INK} />
          {id === 'survive' && <path d={`M${50 + k * 14.5 - 13} 51a13 13 0 0 1 26 0z`} fill={d} stroke={INK} strokeWidth="3.5" />}
        </g>
      ))}
      {id === 'hunt' && <path d="M29 33 46 44M71 33 54 44" stroke={INK} strokeWidth="7" strokeLinecap="round" />}
      {id === 'score' && <path d="M39 70q11 10 22 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />}
      {id === 'survive' && <path d="M43 72q7 5 14 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />}
      {id === 'hunt' && <><path d="M37 72q13-8 26 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" /><path d="M42 69.5l3.5 8 3.5-9.5z" fill="#fff" /></>}
    </svg>
  );
}
