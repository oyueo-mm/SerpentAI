import { DEFAULT_APEX, type ApexParams } from './planner';

/** Apex with a taste for kills: hand-made weights that kill a little more than plain Apex over 120 s (docs/EXPERIMENTS.md). */
export const APEX_ROLES: Record<string, ApexParams> = {
  'apex-hunter': { ...DEFAULT_APEX, bounty: 150, wHunt: 40, wKill: 4 },
};
export const APEX_ROLE_IDS = [...Object.keys(APEX_ROLES), 'apex-survivor'];
