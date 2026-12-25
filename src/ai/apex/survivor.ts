import { decodeAction, encodeAction } from '../../policy/action';
import type { Decision, DecisionContext, Policy } from '../types';
import { ApexPolicy } from './index';
import { DEFAULT_APEX, type ApexBudget, type ApexParams } from './planner';

/** What the fortress needs before it is built. */
export interface CoilConfig {
  /** Body length needed, in circumferences of the tightest circle. */
  wraps: number;
  /** Body length at which it stops growing and coils: longer means a wider ring with slack to pull in. */
  grow: number;
  /** Free room (u) needed between the ring and every foreign body or wall while it closes. */
  room: number;
  /** Highest predicted chance that an opponent crosses the ring before it is closed. */
  risk: number;
  /** Pull the ring in when a foreign body would come this close (u). */
  brush: number;
  /** Leave a closed ring when a foreign body on its line leaves less room than this (u). */
  touch: number;
  /** Coil only in danger, and go back to eating after this many quiet seconds. Absent: stay coiled for good. */
  calm?: number;
}
export const DEFAULT_COIL: CoilConfig = { wraps: 1.12, grow: 2.4, room: 14, risk: 0.3, brush: 20, touch: 1.5 };

/**
 * Survivor: a snake does not collide with itself, so a body that is longer than one full circle can close into a ring.
 * Nobody can enter a closed ring: whoever tries dies on it. Until the ring is possible it plays as Apex; it then waits
 * for a quiet spot, turns at full lock and stays there.
 */
export class SurvivorPolicy implements Policy {
  readonly kind = 'mpc' as const;
  private readonly apex: ApexPolicy;
  /** Direction of the ring (0 = not coiling) and how far (rad) the head has turned in it. */
  private dir = 0;
  private turned = 0;
  /** Quiet seconds since the ring closed (only with `calm`). */
  private quiet = 0;

  constructor(readonly id = 'apex-survivor', params: ApexParams = DEFAULT_APEX, budget?: ApexBudget, readonly coil: CoilConfig = DEFAULT_COIL) {
    this.apex = new ApexPolicy(params, id, budget);
  }

  decide(ctx: DecisionContext): Decision {
    const { self } = ctx;
    const { cruise, turnRate } = this.apex.look(ctx), R = cruise / turnRate, long = self.length >= (this.dir ? this.coil.wraps : this.coil.grow) * 2 * Math.PI * R;
    if (!long) this.dir = 0;
    if (this.coil.calm !== undefined) return this.refuge(ctx, long, turnRate, R, this.coil.calm);
    // Closed ring: nobody can get in. Circle a little wider than necessary, so that there is always room to pull inwards
    // when a body brushes the ring (a snake that grows gets thicker without its head being anywhere near).
    if (this.dir && this.turned > 2 * Math.PI * 1.05) {
      this.apex.observe(ctx);
      let tight = 0;
      for (const q of [0.5, 0.75, 1]) {
        if (self.length < (this.coil.wraps * 2 * Math.PI * R) / q) continue;
        const c = this.apex.planner.circle(this.dir * q);
        tight = c.room;
        if (c.room > this.coil.brush && c.risk < this.coil.risk) return this.turn(ctx, turnRate, R, q);
      }
      if (tight > this.coil.touch) return this.turn(ctx, turnRate, R, 1);
      // A body lies on the ring line itself: step out of the way with the full search and close a new ring.
      this.dir = 0; this.turned = 0;
    }
    const d = this.apex.decide(ctx);
    if (!long) return d;
    const committed = decodeAction(ctx.prevAction).turn;
    const sides = (this.dir ? [this.dir] : committed < 0 ? [-1, 1] : [1, -1]).map((q) => ({ q, ...this.apex.planner.circle(q) }));
    // While closing, only a real obstacle stops the turn; before that the spot must be quiet.
    const ok = sides.filter((s) => (this.dir ? s.room > this.coil.touch : s.room > this.coil.room && s.risk < this.coil.risk)).sort((a, b) => b.room - a.room)[0];
    if (!ok) { this.dir = 0; this.turned = 0; return d; }
    if (ok.q !== this.dir) { this.dir = ok.q; this.turned = 0; }
    return this.turn(ctx, turnRate, R, 1);
  }

  /** The scorer's use of the ring: a shelter for the moments when every plan is dangerous. */
  private refuge(ctx: DecisionContext, long: boolean, turnRate: number, R: number, calm: number): Decision {
    const d = this.apex.decide(ctx), danger = d.debug?.reason === 'evade';
    if (!long || (!this.dir && !danger)) return d;
    const closed = this.dir !== 0 && this.turned > 2 * Math.PI * 1.05;
    this.quiet = closed && !danger ? this.quiet + ctx.holdTicks / ctx.world.rules.tickRate : 0;
    if (closed && this.quiet >= calm) { this.dir = 0; this.turned = 0; return d; }
    const best = (this.dir ? [this.dir] : [1, -1]).map((q) => ({ q, ...this.apex.planner.circle(q) })).filter((c) => (this.dir ? c.room > this.coil.touch : c.room > this.coil.room && c.risk < this.coil.risk)).sort((a, b) => b.room - a.room)[0];
    if (!best) { this.dir = 0; this.turned = 0; return d; }
    if (best.q !== this.dir) { this.dir = best.q; this.turned = 0; }
    return this.turn(ctx, turnRate, R, 1);
  }

  private turn(ctx: DecisionContext, turnRate: number, R: number, q: number): Decision {
    this.turned = Math.min(100, this.turned + (q * turnRate * ctx.holdTicks) / ctx.world.rules.tickRate);
    const { x, y, heading } = ctx.self;
    R /= q;
    return { action: encodeAction(this.dir * q, false), debug: { policy: this.id, reason: 'coil', target: [x - Math.sin(heading) * R * this.dir, y + Math.cos(heading) * R * this.dir] } };
  }

  getState() { return { dir: this.dir, turned: this.turned, quiet: this.quiet }; }
  setState(s: unknown) { Object.assign(this, s as object); }
}
