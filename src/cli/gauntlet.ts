import type { EnvConfig, EpisodeInfo } from '../../rl/bridge/envs';
import { ApexPolicy } from '../ai/apex';
import { DEFAULT_APEX, type ApexBudget, type ApexParams } from '../ai/apex/planner';
import { RULE_PROFILES } from '../sim/profiles';

/** The three specialisations and what each is judged by. */
export const ROLES = ['survivor', 'scorer', 'hunter'] as const;
export type Role = (typeof ROLES)[number];
export const FITNESS: Record<Role, (e: EpisodeInfo) => number> = {
  survivor: (e) => e.survivalS / 120 + 0.02 * (e.maxLength / 1000),
  scorer: (e) => e.maxLength / 1000,
  hunter: (e) => e.kills,
};

/** Every role starts from today's Apex: in the 60 s screen no hand-made hunting variant was shown to kill more (docs/EXPERIMENTS.md). */
export const SEED_ROLES: Record<Role, ApexParams> = {
  survivor: DEFAULT_APEX, scorer: DEFAULT_APEX,
  hunter: DEFAULT_APEX,
};

/** League opponents think with a smaller beam, so that a room full of them stays affordable. */
export const LITE_BUDGET: ApexBudget = { beam: 10, leaves: 5, segments: [0.2, 0.3, 0.3, 0.4, 0.5] };

/** Weights, plus the search budget when it differs from the default. */
export type Genome = ApexParams & { budget?: ApexBudget };
export type League = Record<Role, Genome>;
/** Where each role is trained: hunters where there is something to hunt. */
export const TRAINING: Record<Role, { envs: string[]; seconds: number }> = {
  survivor: { envs: ['pack', 'duel', 'cage', 'famine', 'giants', 'lag', 'physics'], seconds: 90 },
  scorer: { envs: ['mixed', 'pack', 'cage', 'famine', 'giants', 'lag', 'physics'], seconds: 90 },
  hunter: { envs: ['swarm', 'mixed', 'cage', 'famine', 'giants'], seconds: 60 },
};
type Env = Pick<EnvConfig, 'opponents' | 'rules' | 'foodTarget' | 'actionDelay' | 'opponentLength'>;
const n = (id: string, k: number) => new Array<string>(k).fill(id);

/** Extreme environments. `@role` is the current league champion of that role. */
export const GAUNTLET: Record<string, Env> = {
  /** Ordinary mixed room (reference). */
  mixed: { opponents: ['greedy', 'greedy', 'survival', 'survival', 'aggressive', 'aggressive', 'potential', 'potential', 'hybrid', 'hybrid', 'mpc-lite'] },
  /** Many weak snakes: plenty of kills to be had. */
  swarm: { opponents: [...n('greedy', 6), ...n('random', 6), ...n('aggressive', 4)], rules: { worldSize: 2600 }, foodTarget: 1600 },
  /** A pack of hunters in the normal arena. */
  pack: { opponents: [...n('@hunter', 5), ...n('aggressive', 3)] },
  /** One hunter, one small ring. */
  duel: { opponents: ['@hunter'], rules: { worldSize: 1100 }, foodTarget: 160 },
  /** Very crowded small arena. */
  cage: { opponents: [...n('@hunter', 2), ...n('aggressive', 3), ...n('hybrid', 3)], rules: { worldSize: 1500 }, foodTarget: 300 },
  /** Hardly any food: growing means killing. */
  famine: { opponents: [...n('@hunter', 2), ...n('@scorer', 1), ...n('greedy', 3), ...n('hybrid', 2)], rules: { worldSize: 2200 }, foodTarget: 90 },
  /** Everyone else starts ten times as long. */
  giants: { opponents: [...n('@hunter', 2), ...n('aggressive', 2), ...n('hybrid', 3)], rules: { worldSize: 2600 }, opponentLength: 2400 },
  /** Commands act 133 ms late, for everybody. */
  lag: { opponents: [...n('@hunter', 3), ...n('aggressive', 3), ...n('hybrid', 2)], actionDelay: 4 },
  /** Different physics: faster boost, thick snakes turn slowly. */
  physics: { opponents: [...n('@hunter', 3), ...n('aggressive', 3), ...n('hybrid', 2)], rules: RULE_PROFILES['slither-like'], foodTarget: 1600 },
};

export function gauntletConfig(env: string, league: League, maxSteps: number): EnvConfig {
  const g = GAUNTLET[env];
  if (!g) throw new Error(`unknown environment ${env}`);
  const custom = Object.fromEntries(ROLES.map((r) => [`@${r}`, () => new ApexPolicy(league[r], `@${r}`, LITE_BUDGET)]));
  return { scenario: 'D-mixed', ...g, custom, maxSteps, learnerPolicy: 'random' };
}
