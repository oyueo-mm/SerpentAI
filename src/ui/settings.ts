import { t } from '../i18n';
import { BUILTIN_POLICIES } from '../ai/registry';
import type { AgentSpec, MatchConfig } from '../sim/match';
import { DEFAULT_RULES } from '../sim/config';
import { SENSING_DEFAULT } from '../observation/sensors';
import { environment } from './environments';
import { NO_DEBUG, type DebugFlags } from '../render/renderer';

export type Mode = 'home' | 'play' | 'watch' | 'evolution' | 'tournament' | 'lab' | 'vision' | 'calibration';
/** Research pages, grouped behind one tab. */
export const LAB_MODES: Mode[] = ['evolution', 'tournament', 'lab', 'vision', 'calibration'];
export const MODES: Mode[] = ['home', 'play', 'watch', ...LAB_MODES];

export interface ArenaSettings {
  seed: number;
  /** Number of bots per policy id (built-ins and learned model ids). */
  bots: Record<string, number>;
  foodTarget: number;
  /** Arena preset (rules such as arena size come from it); absent in older files. */
  env?: string;
  decisionInterval: number;
  /** Ticks before a bot's decision takes effect (0 = instant; missing in files saved before this setting). */
  actionDelay?: number;
  respawn: boolean;
  /** Sensing distance (u) for heuristics / MPC; learned obs-v1 models keep their fixed ranges. */
  sensing: number;
}

export interface UiSettings {
  speed: number;
  debug: DebugFlags;
  labels: boolean;
  rightOpen: boolean;
  settingsOpen: boolean;
}

export const DEFAULT_UI: UiSettings = { speed: 1, debug: { ...NO_DEBUG }, labels: true, rightOpen: false, settingsOpen: false };

export function defaultArena(mode: 'play' | 'watch', learned: string[] = []): ArenaSettings {
  const bots: Record<string, number> = { random: 1, greedy: 2, survival: 2, aggressive: 2, potential: 2, hybrid: 2, mpc: 2, apex: 1 };
  for (const id of learned.slice(0, 2)) bots[id] = 1;
  return { seed: mode === 'play' ? 1 : 7, bots, foodTarget: DEFAULT_RULES.foodTarget, decisionInterval: 3, respawn: true, sensing: SENSING_DEFAULT };
}

/** Bot ids in a stable display order. */
export function botOrder(bots: Record<string, number>): string[] {
  const builtin = BUILTIN_POLICIES.filter((p) => p in bots);
  const learned = Object.keys(bots).filter((p) => !(BUILTIN_POLICIES as readonly string[]).includes(p)).sort();
  return [...builtin, ...learned];
}

/** Champions keep their own colour everywhere (skins 0–2), the visitor is 3, everyone else shares the rest. */
const OWN_SKIN: Record<string, number> = { apex: 0, 'apex-hunter': 1, 'apex-survivor': 2, human: 3 };

/** Match config for the arena: in Play the human is snake 0; bots follow in policy order. */
export function toMatchConfig(mode: 'play' | 'watch', a: ArenaSettings): MatchConfig {
  const agents: AgentSpec[] = [];
  if (mode === 'play') agents.push({ policy: 'human', label: '나', skin: OWN_SKIN.human });
  for (const id of botOrder(a.bots)) {
    for (let i = 0; i < (a.bots[id] ?? 0); i++) agents.push({ policy: id, label: `${t.nick[id] ?? t.learner}${a.bots[id] > 1 ? ` ${i + 1}` : ''}`, skin: OWN_SKIN[id] ?? 4 + (agents.length % 12) });
  }
  return { seed: a.seed, agents, rules: { ...environment(a.env)?.rules, foodTarget: a.foodTarget }, decisionInterval: a.decisionInterval, actionDelay: a.actionDelay ?? 0, respawn: a.respawn, respawnDelay: 2, sensing: a.sensing ?? SENSING_DEFAULT };
}
