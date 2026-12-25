import type { Decision, DecisionContext } from '../types';
import { ApexPolicy } from './index';
import { DEFAULT_APEX, type ApexBudget, type ApexParams } from './planner';
import { DEFAULT_PREY, PreyModel, type PreyParams } from './prey';

export const HUNTER_APEX: ApexParams = { ...DEFAULT_APEX, wKill: 3, bounty: 100, wRisk: 1 };

/** The Apex planner with a model of its prey: it learns the habits of every opponent it sees and lays its body across their way. */
export class HunterPolicy extends ApexPolicy {
  constructor(id = 'apex-hunter', params: ApexParams = HUNTER_APEX, prey: PreyParams = DEFAULT_PREY, budget?: ApexBudget) {
    super(params, id, budget);
    this.planner.prey = new PreyModel(prey);
  }

  decide(ctx: DecisionContext): Decision {
    this.planner.decisionDt = ctx.holdTicks / ctx.world.rules.tickRate;
    const prey = this.planner.prey!, { cramped, roomy } = prey.params;
    prey.room = Math.max(0, Math.min(1, (ctx.world.rules.worldSize - cramped) / (roomy - cramped)));
    prey.arena = ctx.world.rules.worldSize;
    return super.decide(ctx);
  }

  getState() { return this.planner.prey!.getState(); }
  setState(s: unknown) { this.planner.prey!.setState(s); }
}
