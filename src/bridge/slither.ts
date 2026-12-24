import { ApexPlanner, ROOT_TURNS } from '../ai/apex/planner';
import { Scene } from '../ai/apex/scene';

/**
 * Adapter between the Apex planner and a Slither.io-style game page: reads what the page already shows its player and
 * writes the same inputs the mouse does (pointer offset, boost on/off). It opens no connections, controls only the
 * snake of the person running it, and knows nothing beyond the page's own state.
 *
 * Field names follow the public client notes / open-source user scripts. Older clients call the own snake `snake` and the
 * list `snakes`; newer ones `slither` and `slithers`. Both are accepted.
 */
export interface PageSnake {
  id: number | string;
  xx: number; yy: number;
  /** Actual and wanted heading (rad). */
  ang: number; wang?: number; ehang?: number;
  /** Speed (1 = 31.25 u/s) and body scale (radius = 14.5·sc). */
  sp: number; sc: number;
  /** Body points, tail → neck. */
  pts: ({ xx: number; yy: number; dying?: boolean } | null)[];
  dead?: boolean;
  dead_amt?: number;
}
export interface PageFood { xx: number; yy: number; sz: number; eaten?: boolean }
export interface GamePage {
  slither?: PageSnake | null; snake?: PageSnake | null;
  slithers?: (PageSnake | null)[]; snakes?: (PageSnake | null)[];
  foods?: (PageFood | null)[];
  /** Arena centre coordinate / radius, and the current (shrunk) radius on newer clients. */
  grd?: number; flux_grd?: number; real_flux_grd?: number;
  xm?: number; ym?: number;
  setAcceleration?: (on: 0 | 1) => void;
}

const FRAME = 0.008;
export const SPEED_UNIT = 0.25 / FRAME;
const NSP1 = 5.39, NSP2 = 0.4, NSP3 = 14, MAMU = 0.033;
/** Game units → planner units, chosen so a small snake has the radius (10 u) the planner was tuned with. */
export const SCALE = 10 / 14.5;
const VIEW = 480;

export const cruiseSpeed = (sc: number): number => (NSP1 + NSP2 * sc) * SPEED_UNIT;
export const boostSpeed = NSP3 * SPEED_UNIT;
export const turnRate = (sc: number): number => (MAMU / FRAME) * (0.13 + 0.87 * ((7 - sc) / 6) ** 2);

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Command {
  /** Direction to steer to (rad). */
  heading: number;
  boost: boolean;
  /** Planner's view of the situation, for the on-screen status. */
  reason: string;
  ms: number;
}

export class SlitherPilot {
  private readonly scene = new Scene();
  private prevTurn = 0;

  /** `latency` (s): time until a command issued now is visible in the snake's motion; the plan starts from there. */
  constructor(readonly latency = 0.12, readonly planner = new ApexPlanner()) {}

  /** Own snake, or null while not playing. */
  static self(page: GamePage): PageSnake | null {
    const s = page.slither ?? page.snake;
    return s && !s.dead && !(s.dead_amt && s.dead_amt > 0) && Number.isFinite(s.xx) && Number.isFinite(s.sp) ? s : null;
  }

  readScene(page: GamePage): Scene | null {
    const me = SlitherPilot.self(page);
    if (!me) return null;
    const s = this.scene, k = SCALE, lead = this.latency;
    s.reset();
    s.id = 0; s.view = VIEW;
    const step = (o: PageSnake) => {
      const rate = turnRate(o.sc), d = o.wang === undefined ? 0 : wrap(o.wang - o.ang);
      const omega = Math.max(-rate, Math.min(rate, d / 0.15));
      const h = o.ang + Math.max(-Math.abs(d), Math.min(Math.abs(d), omega * lead)), v = o.sp * SPEED_UNIT, hm = (o.ang + h) / 2;
      return { rate, omega, h, v, x: o.xx + Math.cos(hm) * v * lead, y: o.yy + Math.sin(hm) * v * lead };
    };
    const m = step(me);
    s.x = m.x * k; s.y = m.y * k; s.heading = wrap(m.h);
    s.r = 14.5 * me.sc * k;
    s.cruise = cruiseSpeed(me.sc) * k; s.boost = boostSpeed * k; s.turnRate = m.rate;
    s.eatReach = 8;
    const R = page.real_flux_grd ?? page.flux_grd ?? (page.grd ?? 16384) * 0.98, C = page.grd ?? 16384;
    s.arena = { kind: 'circle', x: C * k, y: C * k, r: R * k };
    let myLength = 0;
    const list = (page.slithers ?? page.snakes ?? []).filter((o): o is PageSnake => !!o);
    if (!list.some((o) => o.id === me.id)) list.push(me);
    for (const o of list) {
      const mine = o.id === me.id;
      if (!mine && (o.dead || (o.dead_amt ?? 0) > 0)) continue;
      const q = mine ? m : step(o), id = mine ? 0 : hash(o.id), r = 14.5 * o.sc * k, v = cruiseSpeed(o.sc);
      const pts = o.pts.filter((p): p is { xx: number; yy: number } => !!p && !p.dying);
      let px = NaN, py = NaN, arc = 0;
      const push = (x: number, y: number) => {
        if (Number.isFinite(px)) {
          const len = Math.hypot(x - px, y - py);
          arc += len;
          if (Math.hypot(x * k - s.x, y * k - s.y) < VIEW + r) s.addSegment(id, px * k, py * k, x * k, y * k, r, Math.max(0, arc / v - lead));
        }
        px = x; py = y;
      };
      for (const p of pts) push(p.xx, p.yy);
      push(o.xx, o.yy);
      push(q.x, q.y);
      if (mine) { myLength = arc; continue; }
      if (Math.hypot(q.x * k - s.x, q.y * k - s.y) < VIEW) {
        s.heads.push({ id, x: q.x * k, y: q.y * k, heading: q.h, omega: q.omega, speed: q.v * k, boostSpeed: boostSpeed * k, turnRate: q.rate, r, length: arc * k });
      }
    }
    s.length = Math.max(1, myLength * k);
    // Boost stops at the minimum size; its exact cost is not exposed by the page, so rules-v1's ratio is assumed.
    s.boostCost = 45; s.boostBudget = Math.max(0, s.length - 160); s.canBoost = s.boostBudget > 10;
    for (const f of page.foods ?? []) {
      if (!f || f.eaten) continue;
      const x = f.xx * k, y = f.yy * k;
      if (Math.hypot(x - s.x, y - s.y) < VIEW) s.addFood(x, y, Math.min(40, 4 * (f.sz / 5) ** 2), Math.min(10, f.sz * 0.5 * k));
    }
    return s;
  }

  decide(page: GamePage): Command | null {
    const t0 = globalThis.performance?.now() ?? 0;
    const s = this.readScene(page);
    if (!s) { this.prevTurn = 0; return null; }
    const p = this.planner.plan(s, this.prevTurn), c = p.candidates[p.best];
    this.prevTurn = ROOT_TURNS.includes(p.turn) ? p.turn : 0;
    // The game turns towards the pointer at full rate, so a partial turn level becomes a nearer target heading.
    const heading = wrap(s.heading + p.turn * s.turnRate * (Math.abs(p.turn) === 1 ? 0.35 : 0.1));
    return { heading, boost: p.boost && s.canBoost, reason: c.dead ? 'danger' : c.risk + c.space > c.food + c.kill ? 'evade' : c.kill > c.food ? 'attack' : 'food', ms: (globalThis.performance?.now() ?? 0) - t0 };
  }

  /** Applies a command through the page's pointer offset and boost switch. */
  static apply(page: GamePage, c: Command): void {
    page.xm = Math.cos(c.heading) * 200;
    page.ym = Math.sin(c.heading) * 200;
    page.setAcceleration?.(c.boost ? 1 : 0);
  }
}

function hash(id: number | string): number {
  if (typeof id === 'number' && Number.isInteger(id) && id > 0) return id;
  let h = 7;
  for (const ch of String(id)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return (h & 0x3fffffff) + 1;
}
