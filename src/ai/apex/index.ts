import { VIEW_RADIUS } from '../../observation/sensors';
import { decodeAction, encodeAction } from '../../policy/action';
import { speedFor, turnRateFor } from '../../sim/config';
import type { Decision, DecisionContext, MpcCandidate, Policy } from '../types';
import { sceneFromWorld } from './fromWorld';
import { ApexPlanner, DEFAULT_APEX, DEFAULT_BUDGET, type ApexBudget, type ApexParams } from './planner';
import { Scene } from './scene';

/** The Apex planner as a Policy over act-v1, with the same perception limit as the other experts. */
export class ApexPolicy implements Policy {
  readonly kind = 'mpc' as const;
  readonly planner: ApexPlanner;
  readonly scene = new Scene();

  constructor(params: ApexParams = DEFAULT_APEX, readonly id = 'apex', budget: ApexBudget = DEFAULT_BUDGET) {
    this.planner = new ApexPlanner(params, budget);
  }

  /** Own movement limits right now. */
  look(ctx: DecisionContext): { cruise: number; turnRate: number } {
    const R = ctx.world.rules, L = ctx.self.length;
    return { cruise: speedFor(R, L, false), turnRate: turnRateFor(R, L) };
  }

  /** Refreshes the planner's maps without searching. */
  observe(ctx: DecisionContext): void {
    sceneFromWorld(ctx.world, ctx.self, ctx.sensing ?? VIEW_RADIUS, this.scene);
    this.planner.observe(this.scene, ctx.committed?.map((c) => ({ ...decodeAction(c.action), seconds: c.ticks / ctx.world.rules.tickRate })));
  }

  decide(ctx: DecisionContext): Decision {
    const t0 = globalThis.performance?.now() ?? 0;
    sceneFromWorld(ctx.world, ctx.self, ctx.sensing ?? VIEW_RADIUS, this.scene);
    const p = this.planner.plan(this.scene, decodeAction(ctx.prevAction).turn, ctx.committed?.map((c) => ({ ...decodeAction(c.action), seconds: c.ticks / ctx.world.rules.tickRate })));
    const evalMs = (globalThis.performance?.now() ?? 0) - t0;
    const candidates: MpcCandidate[] = p.candidates.map((c) => {
      const path = this.planner.pathOf(c);
      return {
        action: encodeAction(c.turn, c.boost), path, hitTime: c.dead && !c.pruned ? c.deadTime : undefined, hit: c.dead && !c.pruned ? path[path.length - 1] : undefined,
        cost: { food: c.food + c.kill, collision: c.dead && !c.pruned ? 1000 : c.risk + c.space, clearance: c.clearance, boost: c.boostCost, terminal: c.field, total: c.dead && !c.pruned ? -1000 : c.total },
      };
    });
    const b = p.candidates[p.best], path = candidates[p.best].path;
    const reason = b.dead || b.risk + b.space > b.food + b.kill ? 'evade' : b.kill > b.food ? 'attack' : b.food > 0 ? 'food' : 'cruise';
    return {
      action: encodeAction(p.turn, p.boost),
      debug: { policy: this.id, reason, target: path[path.length - 1], mpc: { candidates, best: p.best, horizon: this.planner.budget.segments.reduce((a, x) => a + x, 0), evalMs } },
    };
  }
}
