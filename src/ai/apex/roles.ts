import { DEFAULT_APEX, type ApexParams } from './planner';

/** Apex with a taste for kills: hand-made weights, not proven to kill more than plain Apex (docs/EXPERIMENTS.md). */
export const APEX_ROLES: Record<string, ApexParams> = {
  'apex-hunter': { ...DEFAULT_APEX, bounty: 150, wHunt: 40, wKill: 4 },
};
export const APEX_ROLE_IDS = Object.keys(APEX_ROLES);
