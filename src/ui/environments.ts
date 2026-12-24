import { DEFAULT_RULES, type RulesConfig } from '../sim/config';
import { RULE_PROFILES } from '../sim/profiles';

/** Ready-made arenas for the picker. The numbers mirror src/cli/gauntlet.ts where an experiment exists. */
export interface Environment {
  id: string;
  name: string;
  desc: string;
  /** 1 (relaxed) … 5 (extreme): a hand-set hint, not a measurement. */
  level: 1 | 2 | 3 | 4 | 5;
  colors: [string, string];
  bots: Record<string, number>;
  foodTarget: number;
  actionDelay?: number;
  rules?: Partial<RulesConfig>;
}

const F = DEFAULT_RULES.foodTarget;
export const ENVIRONMENTS: Environment[] = [
  { id: 'meadow', name: '풍요의 들판', desc: '먹이가 넘치고 상대는 순합니다. 처음이라면 여기부터.', level: 1, colors: ['#34d399', '#a3e635'], bots: { random: 3, greedy: 3, survival: 2 }, foodTarget: 2600 },
  { id: 'mixed', name: '기본 경기장', desc: '모든 AI가 한데 모인 표준 경기장입니다.', level: 2, colors: ['#22d3ee', '#3b82f6'], bots: {}, foodTarget: F },
  { id: 'famine', name: '기근', desc: '먹이가 거의 없습니다. 크려면 남을 쓰러뜨려야 합니다.', level: 3, colors: ['#fbbf24', '#f97316'], bots: { 'apex-hunter': 2, apex: 1, greedy: 3, hybrid: 2 }, foodTarget: 90, rules: { worldSize: 2200 } },
  { id: 'physics', name: '초고속 세계', desc: '부스트가 훨씬 빠르고, 커질수록 둔해집니다.', level: 3, colors: ['#38bdf8', '#818cf8'], bots: { 'apex-hunter': 2, aggressive: 3, hybrid: 3 }, foodTarget: 1600, rules: RULE_PROFILES['slither-like'] },
  { id: 'swarm', name: '대혼전', desc: '열여섯 마리가 뒤엉킵니다. 쓰러진 지렁이가 곧 먹이입니다.', level: 3, colors: ['#facc15', '#22c55e'], bots: { greedy: 6, random: 6, aggressive: 4 }, foodTarget: 1600, rules: { worldSize: 2600 } },
  { id: 'pack', name: '사냥꾼 무리', desc: '점수보다 처치를 노리는 Apex 사냥꾼 다섯이 돌아다닙니다.', level: 4, colors: ['#fb7185', '#e11d48'], bots: { 'apex-hunter': 5, aggressive: 3 }, foodTarget: F },
  { id: 'duel', name: '1 대 1 결투', desc: '좁은 링에 사냥꾼과 단둘. 도망칠 곳이 없습니다.', level: 5, colors: ['#a78bfa', '#ec4899'], bots: { 'apex-hunter': 1 }, foodTarget: 160, rules: { worldSize: 1100 } },
  { id: 'cage', name: '새장', desc: '작은 경기장에 여덟 마리. 1초 뒤를 못 보면 끝입니다.', level: 5, colors: ['#f472b6', '#7c3aed'], bots: { 'apex-hunter': 2, aggressive: 3, hybrid: 3 }, foodTarget: 300, rules: { worldSize: 1500 } },
  { id: 'elite', name: '최강자전', desc: '가장 강한 탐색 AI만 모인 결승전입니다.', level: 5, colors: ['#fde047', '#f43f5e'], bots: { apex: 2, 'apex-hunter': 1, 'apex-survivor': 1, mpc: 3 }, foodTarget: F },
];

export const environment = (id: string | undefined): Environment | undefined => ENVIRONMENTS.find((e) => e.id === id);
