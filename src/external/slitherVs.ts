import { ApexPlanner, DEFAULT_APEX, type ApexParams } from '../ai/apex/planner';
import { Scene } from '../ai/apex/scene';

/**
 * Plays SLITHER.VS (github.com/adylevy/slither-vs-bots, MIT), an independent single-player browser game with its own
 * physics and bots, with the unchanged Apex weights. The game's code is not part of this repository and is not modified:
 * this file only reads its state around our head and returns a steering angle and the boost key.
 */
interface Vec { x: number; y: number }
export interface GameSnake {
  id: string; name: string; isBot: boolean; head: Vec; path: Vec[]; angle: number; targetAngle: number; radius: number;
  length: number; targetLength: number; score: number; dead: boolean; boosting: boolean; boostEnergy: number;
}
export interface GameState {
  snakes: GameSnake[]; player: GameSnake | null;
  pellets: { x: number; y: number; value: number; radius: number; consumed?: boolean }[];
}

// The game's rules (its constants.ts and GameEngine.ts), in units and seconds.
const ARENA = 3000, CRUISE = 150, BOOST = 300, TURN = 3.6, BOOST_TURN = 0.7, PX = 8;
const DRAIN = 40, BOOST_COST = 3 * PX;
export const VIEW = 480;
/** Heads die when body centrelines come within 0.9 head radii; bodies themselves have no thickness. */
const HIT = 0.9;
const turnRate = (s: GameSnake) => TURN * (1 - (s.radius - 12) / 100);

export function sceneFromGame(g: GameState, omega: (s: GameSnake) => number, s: Scene, view = VIEW): Scene {
  const me = g.player!;
  s.reset();
  s.id = 0; s.x = me.head.x; s.y = me.head.y; s.heading = me.angle; s.r = me.radius; s.length = me.targetLength * PX;
  s.cruise = CRUISE; s.boost = BOOST; s.turnRate = turnRate(me); s.boostTurn = BOOST_TURN;
  s.canBoost = me.boostEnergy > 5 && me.length > 10;
  s.boostCost = BOOST_COST; s.boostBudget = (BOOST_COST * me.boostEnergy) / DRAIN;
  s.eatReach = 0;
  // A dead snake leaves a 20-point pellet every 30 path points (75 u): ~2.1 × its length.
  s.deathDrop = 2.1;
  s.view = view;
  s.arena = { kind: 'square', size: ARENA };
  const slack = (HIT - 1) * me.radius; // foreign bodies: distance to centreline − 0.9 r = (distance − slack) − r
  g.snakes.forEach((o, i) => {
    if (o.dead) return;
    const id = o === me ? 0 : i + 1, P = o.path, reach = view + 20;
    // While a snake still has growth to fill in, its tail stands still.
    let total = Math.hypot(P[0].x - o.head.x, P[0].y - o.head.y);
    for (let k = 1; k < P.length; k++) total += Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y);
    const pending = Math.max(0, o.targetLength * PX - total);
    let px = P[P.length - 1].x, py = P[P.length - 1].y, arc = 0, seg = 0, lx = px, ly = py;
    for (let k = P.length - 2; k >= -1; k--) {
      const q = k < 0 ? o.head : P[k], d = Math.hypot(q.x - lx, q.y - ly);
      arc += d; seg += d; lx = q.x; ly = q.y;
      if (seg < 10 && k >= 0) continue;
      if (Math.hypot(q.x - me.head.x, q.y - me.head.y) < reach) s.addSegment(id, px, py, q.x, q.y, slack, (pending + arc) / CRUISE);
      px = q.x; py = q.y; seg = 0;
    }
    if (o === me || Math.hypot(o.head.x - me.head.x, o.head.y - me.head.y) > view) return;
    s.heads.push({ id, x: o.head.x, y: o.head.y, heading: o.angle, omega: omega(o), speed: o.boosting ? BOOST : CRUISE, boostSpeed: o.boostEnergy > 5 ? BOOST : CRUISE,
      turnRate: turnRate(o), r: slack, length: o.targetLength * PX, headR: o.radius, hitR: HIT * o.radius });
  });
  for (const p of g.pellets) {
    if (!p.consumed && Math.hypot(p.x - me.head.x, p.y - me.head.y) < view) s.addFood(p.x, p.y, p.value * PX, p.radius);
  }
  return s;
}

/** Call once per game frame; replans every 0.1 s. */
export class SlitherVsPilot {
  private readonly planner: ApexPlanner;
  private readonly scene = new Scene();
  private last = new Map<string, number>();
  private clock = Infinity;
  private turn = 0;
  private boost = false;
  constructor(params: ApexParams = DEFAULT_APEX, private readonly view = VIEW) { this.planner = new ApexPlanner(params); }

  planMs = 0; plans = 0;
  /** Consecutive decisions in which every plan collided. */
  doomed = 0;

  /** Returns the heading to steer to during the coming frame of `dt` seconds. */
  frame(g: GameState, dt: number): { angle: number; boost: boolean } {
    const me = g.player!;
    this.clock += dt;
    if (this.clock >= 0.1 - 1e-6) {
      const span = this.clock, t0 = performance.now();
      const om = (o: GameSnake) => {
        const a = this.last.get(o.id);
        if (a === undefined || !Number.isFinite(span)) return 0;
        const d = Math.atan2(Math.sin(o.angle - a), Math.cos(o.angle - a)), m = turnRate(o);
        return Math.max(-m, Math.min(m, d / span));
      };
      const p = this.planner.plan(sceneFromGame(g, om, this.scene, this.view), this.turn);
      this.turn = p.turn; this.boost = p.boost;
      this.doomed = p.candidates[p.best].dead ? this.doomed + 1 : 0;
      this.last = new Map(g.snakes.map((o) => [o.id, o.angle]));
      this.clock = 0;
      this.planMs += performance.now() - t0; this.plans++;
    }
    return { angle: me.angle + this.turn * turnRate(me) * (this.boost ? BOOST_TURN : 1) * dt, boost: this.boost };
  }
}
