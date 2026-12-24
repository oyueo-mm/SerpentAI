import { ApexPlanner, DEFAULT_APEX, type ApexParams } from '../ai/apex/planner';
import { Scene } from '../ai/apex/scene';

/**
 * Network client for "Cobrinha" (github.com/DanielCooding/joguinho-da-cobra, MIT), an online multiplayer worm game with
 * an authoritative WebSocket server. Apex joins like any browser: it sees only the broadcast `state` messages and sends
 * only `angle`, `boost` and `respawn`. Meant for servers you run yourself.
 */
export interface NetPlayer {
  id: string; name: string; angle: number; x: number; y: number; radius: number; mass: number; boosting: boolean; isBot: boolean;
  /** Head first. */
  snake: [number, number][];
}
export interface NetState { players: NetPlayer[]; foods: [number, number, number, number, number][] }

// Rules from the game's server.js, in units and seconds.
export const TICK = 0.05;
const WORLD = 4000, CRUISE = 155, BOOST = 272, BOOST_MASS = 14, DRAIN = 2.1, PER_MASS = 3.2, HIT = 0.82;
/** How far Apex looks. The server sends the whole map; a wider view costs planning time but finds more food. */
export const DEFAULT_VIEW = 1000;
/** Tuned weights plus the long-range food field, which pays off only with the wide view (+23 ± 21 mass on 48 new seeds). */
export const COBRINHA_APEX: ApexParams = { ...DEFAULT_APEX, wFar: 0.1, farLen: 300 };
const lengthOf = (mass: number) => 70 + mass * PER_MASS;
const turnRate = (mass: number) => Math.max(1.7, Math.min(3.3, 3.3 - mass * 0.0018));

export function sceneFromState(st: NetState, me: NetPlayer, omega: (p: NetPlayer) => number, s: Scene, view = DEFAULT_VIEW): Scene {
  s.reset();
  s.id = 0; s.x = me.x; s.y = me.y; s.heading = me.angle; s.length = lengthOf(me.mass);
  s.r = HIT * me.radius; s.eatReach = (1 - HIT) * me.radius;
  s.cruise = CRUISE; s.boost = BOOST; s.turnRate = turnRate(me.mass);
  s.canBoost = me.mass > BOOST_MASS + 1;
  s.boostCost = DRAIN * PER_MASS; s.boostBudget = Math.max(0, me.mass - BOOST_MASS) * PER_MASS;
  s.deathDrop = 0.5;
  s.view = view;
  s.arena = { kind: 'square', size: WORLD };
  st.players.forEach((o, i) => {
    const id = o.id === me.id ? 0 : i + 1, P = o.snake, r = HIT * o.radius, reach = view + r;
    let total = 0;
    for (let k = 1; k < P.length; k++) total += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    // Growth not filled in yet: the tail stands still.
    let arc = Math.max(0, lengthOf(o.mass) - total);
    for (let k = P.length - 2; k >= 0; k--) {
      const [ax, ay] = P[k + 1], [bx, by] = P[k];
      arc += Math.hypot(bx - ax, by - ay);
      if (Math.hypot(bx - me.x, by - me.y) < reach) s.addSegment(id, ax, ay, bx, by, r, arc / CRUISE);
    }
    if (id === 0 || Math.hypot(o.x - me.x, o.y - me.y) > view) return;
    s.heads.push({ id, x: o.x, y: o.y, heading: o.angle, omega: omega(o), speed: o.boosting ? BOOST : CRUISE, boostSpeed: o.mass > BOOST_MASS ? BOOST : CRUISE,
      turnRate: turnRate(o.mass), r, length: lengthOf(o.mass) });
  });
  for (const [x, y, mass] of st.foods) {
    if (Math.hypot(x - me.x, y - me.y) < view) s.addFood(x, y, mass * PER_MASS, 3.2 + Math.sqrt(Math.max(0.1, mass)) * 1.5);
  }
  return s;
}

/** Turns each `state` message into the steering command for the next server tick; replans every second tick. */
export class CobrinhaPilot {
  private readonly planner: ApexPlanner;
  private readonly scene = new Scene();
  private last = new Map<string, number>();
  private n = 0;
  private turn = 0;
  private boost = false;
  planMs = 0; plans = 0;

  constructor(params: ApexParams = COBRINHA_APEX, private readonly view = DEFAULT_VIEW) { this.planner = new ApexPlanner(params); }

  command(st: NetState, id: string): { angle: number; boost: boolean } | null {
    const me = st.players.find((p) => p.id === id);
    if (!me) { this.n = 0; this.turn = 0; return null; }
    const rate = turnRate(me.mass);
    if (this.n++ % 2 === 0) {
      const t0 = performance.now();
      const p = this.planner.plan(sceneFromState(st, me, (o) => {
        const a = this.last.get(o.id);
        if (a === undefined) return 0;
        const m = turnRate(o.mass);
        return Math.max(-m, Math.min(m, Math.atan2(Math.sin(o.angle - a), Math.cos(o.angle - a)) / TICK));
      }, this.scene, this.view), this.turn);
      this.turn = p.turn; this.boost = p.boost;
      this.planMs += performance.now() - t0; this.plans++;
    }
    this.last = new Map(st.players.map((p) => [p.id, p.angle]));
    return { angle: me.angle + this.turn * rate * TICK, boost: this.boost };
  }
}
