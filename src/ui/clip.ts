import { Match, type MatchConfig } from '../sim/match';
import type { Policy } from '../ai/types';

/** A recorded match: the action of every snake at every decision tick (base 36, '.' = dead). */
export interface Clip {
  env: string;
  focus: number;
  /** Shown window in ticks. */
  from: number;
  to: number;
  config: MatchConfig;
  log: string[];
  end: { length: number; kills: number };
}

/** The same engine plays the recorded actions, so the picture is the real match. */
export function replay(clip: Clip): Match {
  const m = new Match({ ...clip.config, agents: clip.config.agents.map((a) => ({ ...a, policy: 'human' })) });
  m.agents.forEach((a, i) => {
    (a.spec as { policy: string }).policy = clip.config.agents[i].policy;
    a.policy = { id: a.spec.policy, kind: 'heuristic', decide: ({ world }) => ({ action: parseInt(clip.log[i][world.tick / m.decisionInterval], 36) || 0 }) } as Policy;
  });
  return m;
}
