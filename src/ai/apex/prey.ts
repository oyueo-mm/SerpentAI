import type { Scene, SceneHead } from './scene';

const CELL = 12;
const DT = 0.1;
/** Prey is played forward this far: the length of a plan plus the time the body stays behind it. */
const STEPS = 34;
const MODELS = 2;
const MAX = 8;

export interface PreyParams {
  /** Multiplier on the worth of a predicted kill. */
  weight: number;
  /** Extra worth (u) of every kill, on top of its remains. */
  bounty: number;
  /** Pull (u) towards the spots prey is about to pass, its length scale (u), and how far ahead (s) of the prey to aim. */
  pull: number; pullLen: number; pullLead: number;
  /** Least trust in a model before it counts. */
  floor: number;
  /** The body must be there this long (s) before the prey. */
  gap: number;
  /** Share of the predicted path that counts as a danger to the hunter itself. */
  dread: number;
  /** How much of the general suspicion (sudden turns, boosting across the bow) is dropped for an opponent whose habits are known. */
  ease: number;
  /** Pull (u) of the whole crowd of careless opponents, summed: where many heads pass, a long body catches some of them later. */
  crowd: number;
  /** Arena widths (u) between which the pulls grow from nothing to full: in a cramped arena prey comes by itself and chasing it only costs lives. */
  cramped: number; roomy: number;
}
export const DEFAULT_PREY: PreyParams = { weight: 1, bounty: 100, pull: 45, pullLen: 100, pullLead: 0.7, floor: 0.25, gap: 0.12, dread: 0.6, ease: 0, crowd: 40, cramped: 1500, roomy: 2100 };

interface Trust { seek: number; hold: number; x: number; y: number; h: number; seekH: number; holdH: number; wall: boolean }
interface Track { o: SceneHead; w: number; worth: number; n: number; X: Float64Array; Y: Float64Array; late: Float32Array; no: Int32Array; stamp: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * What the hunter knows about its prey. Every opponent is compared with two simple habits while it is in view: it heads
 * for the most attractive food, or it keeps turning the way it turns now. The better a habit has predicted an opponent
 * so far, the more a plan is worth that lays the body across the path the habit predicts. Opponents that dodge break the
 * prediction exactly when a body is in their way, which lowers the trust quickly.
 */
export class PreyModel {
  readonly tracks: Track[] = [];
  private pool: Track[] = [];
  private known = new Map<number, Trust>();
  /** 0 … 1: how much of the pulls applies in this arena. Set by the policy. */
  room = 1;
  private N = 0; private ox = 0; private oy = 0; private stamp = 0;

  constructor(readonly params: PreyParams = DEFAULT_PREY) {}

  /** Compares every opponent with what its habits predicted `dt` seconds ago, then predicts again. */
  build(s: Scene, N: number, ox: number, oy: number, dt: number): void {
    this.N = N; this.ox = ox; this.oy = oy;
    this.tracks.length = 0;
    const heads = [...s.heads].sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    const seen = new Set<number>();
    let used = 0;
    for (const o of heads) {
      seen.add(o.id);
      let k = this.known.get(o.id);
      const moved = k ? Math.hypot(o.x - k.x, o.y - k.y) : Infinity;
      if (k && moved < 3 * o.boostSpeed * dt + 5) {
        const tol = Math.max(0.05, 0.3 * o.turnRate * dt), rate = k.wall ? 0.35 : 0.07;
        k.seek += rate * (+(Math.abs(wrap(o.heading - k.seekH)) < tol) - k.seek);
        k.hold += rate * (+(Math.abs(wrap(o.heading - k.holdH)) < tol) - k.hold);
      } else k = { seek: 0.4, hold: 0.2, x: 0, y: 0, h: 0, seekH: 0, holdH: 0, wall: false };
      k.x = o.x; k.y = o.y; k.h = o.heading; k.wall = false;
      this.known.set(o.id, k);
      const near = Math.hypot(o.x - s.x, o.y - s.y) < 420;
      for (let m = 0; m < MODELS; m++) {
        const trust = m === 0 ? k.seek : k.hold;
        const t = (this.pool[used] ??= { o, w: 0, worth: 0, n: 0, X: new Float64Array(STEPS), Y: new Float64Array(STEPS), late: new Float32Array(0), no: new Int32Array(0), stamp: 0 });
        t.o = o;
        const died = this.run(s, t, m, near && used < MAX ? STEPS : 5);
        const om = m === 0 ? this.firstTurn : o.omega;
        if (m === 0) k.seekH = o.heading + om * dt; else k.holdH = o.heading + om * dt;
        // A body in the way of the habit: the next observation tells a dodger from a careless one.
        if (died && t.n < 6) k.wall = true;
        // Prey that dies anyway needs no hunter.
        if (died || !near || used >= MAX || trust < this.params.floor) continue;
        t.w = m === 0 ? k.seek : Math.max(0, k.hold - 0.5 * k.seek);
        if (t.w <= 0.05) continue;
        t.worth = Math.min(900, s.deathDrop * o.length) + this.params.bounty;
        this.draw(s, t);
        this.tracks.push(t); used++;
      }
    }
    for (const id of this.known.keys()) if (!seen.has(id)) this.known.delete(id);
  }

  /** Share of the general suspicion that stays for an opponent. */
  suspicion(id: number): number {
    const k = this.known.get(id);
    return k ? 1 - this.params.ease * Math.max(k.seek, k.hold) : 1;
  }

  private firstTurn = 0;
  /** Plays one habit forward; true if the prey runs into something that is already there. */
  private run(s: Scene, t: Track, model: number, steps: number): boolean {
    const o = t.o, eaten = new Set<number>(), hr = o.headR ?? o.r;
    let x = o.x, y = o.y, h = o.heading, goal = -1;
    this.firstTurn = 0;
    for (let i = 0; i < steps; i++) {
      let om = o.omega;
      if (model === 0) {
        if (goal < 0 || i % 2 === 0) {
          goal = -1;
          let best = 0;
          for (let f = 0; f < s.nFood; f++) {
            const dx = s.fx[f] - x, dy = s.fy[f] - y, d = Math.hypot(dx, dy);
            if (d > 480 || s.fv[f] / (d + 30) <= best || eaten.has(f)) continue;
            const v = s.fv[f] / (d + 30 + 60 * Math.abs(wrap(Math.atan2(dy, dx) - h)));
            if (v > best) { best = v; goal = f; }
          }
        }
        om = goal < 0 ? 0 : Math.max(-o.turnRate, Math.min(o.turnRate, wrap(Math.atan2(s.fy[goal] - y, s.fx[goal] - x) - h) / DT));
        if (i === 0) this.firstTurn = om;
      }
      h += om * DT; x += Math.cos(h) * o.speed * DT; y += Math.sin(h) * o.speed * DT;
      if (goal >= 0 && Math.hypot(s.fx[goal] - x, s.fy[goal] - y) < o.r + s.eatReach + s.fr[goal] + 4) { eaten.add(goal); goal = -1; }
      t.X[i] = x; t.Y[i] = y; t.n = i + 1;
      if (s.wallDist(x, y) < hr) return true;
      const at = (i + 1) * DT;
      for (let k = 0; k < s.nSeg; k++) {
        if (s.owner[k] === o.id || s.expiry[k] < at) continue;
        const R = hr + s.sr[k], mx = s.ax[k] - x, my = s.ay[k] - y;
        if (mx * mx + my * my > (R + 20) ** 2) continue;
        const dx = s.bx[k] - s.ax[k], dy = s.by[k] - s.ay[k], l2 = dx * dx + dy * dy;
        const u = l2 > 0 ? Math.max(0, Math.min(1, -(mx * dx + my * dy) / l2)) : 0;
        if ((mx + u * dx) ** 2 + (my + u * dy) ** 2 < R * R) return true;
      }
    }
    return false;
  }

  /** Marks, per cell, the last moment the prey's head would touch a body lying there. */
  private draw(s: Scene, t: Track): void {
    const { N, ox, oy } = this, M = N * N;
    if (t.late.length !== M) { t.late = new Float32Array(M); t.no = new Int32Array(M); }
    const no = (t.stamp = ++this.stamp), R = 0.85 * (t.o.hitR ?? t.o.r + s.r), k = Math.ceil(R / CELL);
    for (let i = 0; i < t.n; i++) {
      const gx = Math.floor((t.X[i] - ox) / CELL), gy = Math.floor((t.Y[i] - oy) / CELL);
      for (let cy = Math.max(0, gy - k); cy <= Math.min(N - 1, gy + k); cy++) for (let cx = Math.max(0, gx - k); cx <= Math.min(N - 1, gx + k); cx++) {
        const dx = ox + (cx + 0.5) * CELL - t.X[i], dy = oy + (cy + 0.5) * CELL - t.Y[i], c = cy * N + cx;
        if (dx * dx + dy * dy < R * R) { t.no[c] = no; t.late[c] = (i + 1) * DT; }
      }
    }
  }

  /** Worth of having the head at (x, y) at time t; `done` = prey this plan already has (bit per track). Sets `hits`. */
  hits = 0;
  gain(x: number, y: number, t: number, done: number): number {
    const cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL), N = this.N;
    this.hits = done;
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return 0;
    const c = cy * N + cx;
    let v = 0;
    for (let i = 0; i < this.tracks.length; i++) {
      const p = this.tracks[i];
      if (done & (1 << i) || p.no[c] !== p.stamp || p.late[c] < t + this.params.gap) continue;
      this.hits |= 1 << i;
      v += p.w * p.worth * Math.exp(-p.late[c] / 4);
    }
    return this.params.weight * v;
  }

  /** Pull towards the spot some prey passes `pullLead` seconds after t. */
  pull(x: number, y: number, t: number): number {
    const P = this.params;
    if (this.room <= 0) return 0;
    let best = 0, sum = 0;
    for (const p of this.tracks) {
      const i = Math.min(p.n - 1, Math.round((t + P.pullLead) / DT)), v = p.w * Math.exp(-Math.hypot(p.X[i] - x, p.Y[i] - y) / P.pullLen);
      sum += v;
      if (v > best) best = v;
    }
    return this.room * (P.pull * best + P.crowd * sum);
  }

  getState(): unknown { return [...this.known].map(([id, k]) => [id, { ...k }]); }
  setState(s: unknown): void { this.known = new Map((s as [number, Trust][]).map(([id, k]) => [id, { ...k }])); }
}
