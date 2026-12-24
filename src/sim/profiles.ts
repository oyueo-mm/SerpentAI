import type { RulesConfig } from './config';

/**
 * Alternative rule sets for transfer experiments (not comparable with rules-v1 scores).
 *
 * `slither-like` uses the movement constants of the public Slither.io protocol notes (ClitherProject, packet "a"),
 * converted with one frame = 8 ms and position step = sp / 4 per frame:
 *   cruise  = (5.39 + 0.4·sc)·31.25 = 181 u/s at sc 1, +12.5 u/s per unit of sc      boost = 14·31.25 = 437 u/s
 *   turning = 0.033 rad/frame = 4.125 rad/s × (0.13 + 0.87·((7 − sc)/6)²), sc = body scale 1 … 6, radius = 14.5·sc
 * Length → scale, food and boost cost are NOT known exactly; those values are approximations chosen by hand.
 */
export const RULE_PROFILES: Record<string, Partial<RulesConfig>> = {
  'slither-like': {
    worldSize: 4200, baseSpeed: 181, boostSpeed: 437, maxTurnRate: 4.125, startLength: 420, minLength: 200, boostMinLength: 260, boostCost: 60,
    radiusBase: 14.5, radiusExponent: 0.45, radiusMax: 87, pathSpacing: 8, maxSubstepDistance: 6, eatReach: 14, foodTarget: 1600,
    girth: { max: 6, speedPerGirth: 12.5, turnFloor: 0.13 },
  },
};
