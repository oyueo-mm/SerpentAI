import { DEFAULT_APEX, type ApexParams } from './planner';

/** Specialised Apex planners (docs/EXPERIMENTS.md). Same search, different goals. */
export const APEX_ROLES: Record<string, ApexParams> = {
  'apex-survivor': DEFAULT_APEX,
  'apex-hunter': { ...DEFAULT_APEX, bounty: 150, wHunt: 40, wKill: 4 },
};
export const APEX_ROLE_IDS = Object.keys(APEX_ROLES);
