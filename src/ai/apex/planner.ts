import type { PreyModel } from './prey';
import { Scene, type SceneHead } from './scene';

/**
 * Apex planner: receding-horizon beam search over piecewise-constant turn/boost plans, scored in units of body length.
 *
 *   1. obstacle map      nearest foreign capsule per 12 u cell (exact distance at query time, tails expire)
 *   2. opponent hazard   P(an opponent's new body covers a cell by time t), from several motion hypotheses per head
 *   3. arrival map       earliest time any opponent head can reach a cell (for contested food and free space)
 *   4. beam search       ~2.4 s, 18 root actions, food / clearance / hazard / boost cost + food field beyond the plan
 *   5. leaf refinement   territory that is still reachable before the opponents (anti-encirclement) and how many
 *                        escape manoeuvres of nearby opponents the plan cuts off (kills)
 *
 * It knows nothing about the simulator: everything comes from a Scene.
 */
export interface ApexParams {
  /** Discount time (s) of food eaten later in the plan. */
  foodTau: number;
  /** Weight and length scale (u) of the food field beyond the plan. */
  wField: number; fieldLen: number;
  /** Second, long-range food field: weight and length scale (u). Leads the way when nothing is close. */
  wFar: number; farLen: number;
  /** The fields are read this far (u) ahead of the end of the plan: food behind the head costs a U-turn. */
  lead: number;
  /** Multiplier for food an opponent can reach first. */
  contested: number;
  /** Soft clearance margin (u) and its cost per second at contact. */
  margin: number; wClear: number;
  /** Cost of the predicted death probability, per (200 u + own length). */
  wRisk: number;
  /** Hazards further in the future than ~riskTau can still be avoided by replanning. */
  riskTau: number;
  /** Probability mass of the hostile hypotheses (boosting across our bow). */
  hostile: number;
  wBoost: number;
  /** Cost of ending without free territory; territory (cells) considered enough. */
  wSpace: number; spaceNeed: number;
  /** Thicker snakes need more room: territory counts relative to spaceNeed · (r / 12)^spaceGrow. */
  spaceGrow: number;
  /** Fraction of a trapped opponent's remains counted as gain. */
  wKill: number;
  /** Cost of ending next to the wall. */
  wWall: number;
  /** Bounty (u) for every opponent the plan traps, on top of its remains. */
  bounty: number;
  /** Hunting: reward (u) for ending in front of an opponent's head, its length scale (u) and how far ahead (s) to aim. */
  wHunt: number; huntLen: number; huntLead: number;
  /** Encirclement: value of the room (up to trapNeed cells) a plan takes away from a nearby opponent, per unit of its worth. */
  wTrap: number; trapNeed: number;
  /** Duel: weight of the opponents' predicted deaths when they react to the plan step by step (simulated, see duelValue). */
  wDuel: number;
}

/** Hand-set starting point of the tuning. */
export const BASE_APEX: ApexParams = {
  foodTau: 3, wField: 0.25, fieldLen: 120, wFar: 0, farLen: 300, lead: 0, contested: 0.5, margin: 18, wClear: 40, wRisk: 0.5, riskTau: 1.2, hostile: 0.2,
  wBoost: 1, wSpace: 0.6, spaceNeed: 160, spaceGrow: 0, wKill: 0.5, wWall: 20,
  bounty: 0, wHunt: 0, huntLen: 150, huntLead: 0.6, wTrap: 0, trapNeed: 300, wDuel: 0,
};
/** Selected on seeds 810000–810023 among 14 variants, confirmed on 830000–830047 (docs/EXPERIMENTS.md §Apex). */
export const DEFAULT_APEX: ApexParams = {
  ...BASE_APEX, foodTau: 10, wField: 1.2, fieldLen: 90, contested: 1, margin: 10, wRisk: 0.3, wBoost: 2, wKill: 1.5,
};

export interface ApexBudget {
  beam: number;
  leaves: number;
  /** Duration (s) of each plan segment. */
  segments: number[];
}
export const DEFAULT_BUDGET: ApexBudget = { beam: 36, leaves: 14, segments: [0.2, 0.2, 0.3, 0.3, 0.4, 0.5, 0.5] };

export const ROOT_TURNS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
const TURNS = [-1, -0.5, 0, 0.5, 1];
const CELL = 12;
const DT = 1 / 15;
const BIN = 0.2;
const BINS = 14;
const FCELL = 48;
const GCELL = 40;
const FAR = 200;

export interface ApexCandidate {
  /** Index into ROOT_TURNS and boost flag. */
  turn: number; boost: boolean;
  total: number;
  food: number; clearance: number; risk: number; boostCost: number; field: number; space: number; kill: number;
  /** dead: every plan with this root action collides. pruned: alive, but dropped from the beam as clearly worse. */
  dead: boolean; pruned: boolean; deadTime: number;
  leaf: number;
}
/** A command that is already on its way and will run for `seconds` before the planned action takes effect. */
export interface ApexCommitted { turn: number; boost: boolean; seconds: number }
export interface ApexPlan {
  turn: number; boost: boolean;
  best: number;
  candidates: ApexCandidate[];
}

export class ApexPlanner {
  private N = 0;
  private near = new Int32Array(0);
  private dist = new Float32Array(0);
  private hazard = new Float32Array(0);
  private stampId = new Int32Array(0);
  private stampNo = 0;
  private arrive = new Float32Array(0);
  private ownBlock = new Uint8Array(0);
  private queue = new Int32Array(0);
  private seen = new Int32Array(0);
  private seenNo = 0;
  private ox = 0; private oy = 0;
  private FN = 0; private fHead = new Int32Array(0); private fNext = new Int32Array(1024); private fEff = new Float64Array(1024);
  private GN = 0; private field = new Float64Array(0); private far = new Float64Array(0);
  // node pool
  private cap = 0; private n = 0;
  private nx!: Float64Array; private ny!: Float64Array; private nh!: Float64Array; private nt!: Float64Array;
  private nscore!: Float64Array; private nfood!: Float64Array; private nclear!: Float64Array; private nrisk!: Float64Array; private nboost!: Float64Array; private nfield!: Float64Array; private nhunt!: Float64Array; private nkill!: Float64Array;
  private nturn!: Float64Array; private nroot!: Int32Array; private nparent!: Int32Array; private nb!: Uint8Array;
  private eatAt!: Int32Array; private eatN!: Int32Array;
  private eaten = new Int32Array(4096); private eatenLen = 0;
  /** Per-node bitset of eaten pellets. */
  private bits = new Int32Array(0); private words = 0;
  /** Lookup tables: exp(−4i / fieldLen), and per plan step exp(−t / foodTau), exp(−t / riskTau). */
  private readonly expField: Float64Array; private readonly expFar: Float64Array; private readonly expFood: Float64Array; private readonly expRisk: Float64Array;
  private s!: Scene;
  /** Habits of the opponents (hunter only), and per node which of them the plan already has. */
  prey?: PreyModel;
  /** Seconds between two decisions (for the prey model). */
  decisionDt = 0.1;
  private nprey = new Int32Array(0);

  constructor(readonly params: ApexParams = DEFAULT_APEX, readonly budget: ApexBudget = DEFAULT_BUDGET) {
    this.expField = Float64Array.from({ length: 1024 }, (_, i) => Math.exp((-4 * i) / params.fieldLen));
    this.expFar = Float64Array.from({ length: 1024 }, (_, i) => Math.exp((-4 * i) / params.farLen));
    this.expFood = Float64Array.from({ length: 128 }, (_, i) => Math.exp((-i * DT) / params.foodTau));
    this.expRisk = Float64Array.from({ length: 128 }, (_, i) => Math.exp((-i * DT) / params.riskTau));
  }

  // ------------------------------------------------------------------ maps
  private alloc(view: number): void {
    const N = Math.ceil((2 * view) / CELL);
    if (N !== this.N) {
      this.N = N;
      const M = N * N;
      this.near = new Int32Array(M); this.dist = new Float32Array(M); this.hazard = new Float32Array(M * BINS); this.stampId = new Int32Array(M);
      this.arrive = new Float32Array(M); this.ownBlock = new Uint8Array(M); this.queue = new Int32Array(M * 4); this.seen = new Int32Array(M);
      this.stampNo = 0; this.seenNo = 0;
      this.FN = Math.ceil((2 * view) / FCELL); this.fHead = new Int32Array(this.FN * this.FN);
      this.GN = Math.ceil((2 * view) / GCELL); this.field = new Float64Array(this.GN * this.GN); this.far = new Float64Array(this.GN * this.GN);
    }
    const cap = 1 + 18 + this.budget.beam * 10 * this.budget.segments.length + 64;
    if (cap > this.cap) {
      this.cap = cap;
      const f = () => new Float64Array(cap), i = () => new Int32Array(cap);
      this.nx = f(); this.ny = f(); this.nh = f(); this.nt = f(); this.nscore = f(); this.nfood = f(); this.nclear = f(); this.nrisk = f(); this.nboost = f(); this.nfield = f(); this.nhunt = f(); this.nkill = f();
      this.nturn = f(); this.nroot = i(); this.nparent = i(); this.nb = new Uint8Array(cap); this.eatAt = i(); this.eatN = i(); this.nprey = i();
    }
  }

  private segDist(k: number, x: number, y: number): number {
    const s = this.s, ax = s.ax[k], ay = s.ay[k], dx = s.bx[k] - ax, dy = s.by[k] - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const cx = ax + t * dx - x, cy = ay + t * dy - y;
    return Math.sqrt(cx * cx + cy * cy) - s.sr[k];
  }

  private buildObstacles(): void {
    const { s, N, near, dist } = this;
    near.fill(-1); dist.fill(FAR); this.ownBlock.fill(0);
    for (let k = 0; k < s.nSeg; k++) {
      const len = Math.hypot(s.bx[k] - s.ax[k], s.by[k] - s.ay[k]), m = Math.max(1, Math.ceil(len / (CELL * 0.8)));
      const own = s.owner[k] === s.id;
      for (let j = 0; j <= m; j++) {
        const cx = Math.floor((s.ax[k] + ((s.bx[k] - s.ax[k]) * j) / m - this.ox) / CELL), cy = Math.floor((s.ay[k] + ((s.by[k] - s.ay[k]) * j) / m - this.oy) / CELL);
        if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
        const c = cy * N + cx;
        if (own) { this.ownBlock[c] = 1; continue; }
        const d = this.segDist(k, this.ox + (cx + 0.5) * CELL, this.oy + (cy + 0.5) * CELL);
        if (near[c] < 0 || d < dist[c]) { near[c] = k; dist[c] = d; }
      }
    }
    // Two-pass nearest-feature propagation (8SSED) with exact capsule distances.
    const relax = (c: number, x: number, y: number, o: number) => {
      const k = near[o];
      if (k < 0 || k === near[c] || dist[o] - CELL * 1.5 > dist[c]) return;
      const d = this.segDist(k, x, y);
      if (d < dist[c]) { dist[c] = d; near[c] = k; }
    };
    for (let cy = 0; cy < N; cy++) {
      const y = this.oy + (cy + 0.5) * CELL;
      for (let cx = 0; cx < N; cx++) {
        const c = cy * N + cx, x = this.ox + (cx + 0.5) * CELL;
        if (cx > 0) relax(c, x, y, c - 1);
        if (cy > 0) { relax(c, x, y, c - N); if (cx > 0) relax(c, x, y, c - N - 1); if (cx < N - 1) relax(c, x, y, c - N + 1); }
      }
      for (let cx = N - 2; cx >= 0; cx--) relax(cy * N + cx, this.ox + (cx + 0.5) * CELL, y, cy * N + cx + 1);
    }
    for (let cy = N - 1; cy >= 0; cy--) {
      const y = this.oy + (cy + 0.5) * CELL;
      for (let cx = N - 1; cx >= 0; cx--) {
        const c = cy * N + cx, x = this.ox + (cx + 0.5) * CELL;
        if (cx < N - 1) relax(c, x, y, c + 1);
        if (cy < N - 1) { relax(c, x, y, c + N); if (cx > 0) relax(c, x, y, c + N - 1); if (cx < N - 1) relax(c, x, y, c + N + 1); }
      }
      for (let cx = 1; cx < N; cx++) relax(cy * N + cx, this.ox + (cx + 0.5) * CELL, y, cy * N + cx - 1);
    }
  }

  /** Distance (u) from a point to the nearest foreign body surface or wall at time t, capped at FAR. */
  bodyDist(x: number, y: number, t: number): number {
    const { s, N, near } = this;
    let best = Math.min(FAR, s.wallDist(x, y));
    const gx = Math.floor((x - this.ox) / CELL - 0.5), gy = Math.floor((y - this.oy) / CELL - 0.5);
    let p0 = -1, p1 = -1, p2 = -1;
    for (let j = 0; j < 4; j++) {
      const cx = gx + (j & 1), cy = gy + (j >> 1);
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
      let k = near[cy * N + cx];
      if (k < 0 || k === p0 || k === p1 || k === p2) continue;
      p2 = p1; p1 = p0; p0 = k;
      if (s.expiry[k] + 0.12 < t) {
        // This stretch of tail will be gone: use the first capsule of the same body that is still there.
        const o = s.owner[k];
        while (k + 1 < s.nSeg && s.owner[k + 1] === o && s.expiry[k] + 0.12 < t) k++;
      }
      const d = this.segDist(k, x, y);
      if (d < best) best = d;
    }
    return best;
  }

  private stamp(x: number, y: number, rad: number, bin: number, w: number, no: number): void {
    const { N, stampId, hazard } = this, M = N * N;
    const x0 = Math.max(0, Math.floor((x - rad - this.ox) / CELL)), x1 = Math.min(N - 1, Math.floor((x + rad - this.ox) / CELL));
    const y0 = Math.max(0, Math.floor((y - rad - this.oy) / CELL)), y1 = Math.min(N - 1, Math.floor((y + rad - this.oy) / CELL));
    const r2 = rad * rad;
    for (let cy = y0; cy <= y1; cy++) {
      const dy = this.oy + (cy + 0.5) * CELL - y;
      for (let cx = x0; cx <= x1; cx++) {
        const c = cy * N + cx;
        if (stampId[c] === no) continue;
        const dx = this.ox + (cx + 0.5) * CELL - x;
        if (dx * dx + dy * dy < r2) { stampId[c] = no; hazard[bin * M + c] += w; }
      }
    }
  }

  private buildHazard(): void {
    const { s, N, hazard, params: P } = this, M = N * N;
    hazard.fill(0);
    const H = BINS * BIN;
    const run = (o: SceneHead, omega: (t: number, x: number, y: number, h: number) => number, v: number, w: number) => {
      const no = ++this.stampNo;
      let x = o.x, y = o.y, h = o.heading;
      const step = 0.05, rad = o.r + s.r;
      for (let t = step; t < H; t += step) {
        const om = omega(t, x, y, h);
        h += om * step; x += Math.cos(h) * v * step; y += Math.sin(h) * v * step;
        if (Math.abs(x - s.x) > s.view + 60 || Math.abs(y - s.y) > s.view + 60) break;
        this.stamp(x, y, rad, Math.min(BINS - 1, Math.floor(t / BIN)), w, no);
      }
    };
    const calm = 1 - P.hostile;
    const vx = Math.cos(s.heading) * s.cruise, vy = Math.sin(s.heading) * s.cruise;
    for (const o of s.heads) {
      const reachable = Math.hypot(o.x - s.x, o.y - s.y) < 1.2 * (s.boost + o.boostSpeed);
      if (!reachable) continue;
      const sus = this.prey ? this.prey.suspicion(o.id) : 1;
      run(o, (t) => (t < 0.5 ? o.omega : 0), o.speed, 0.4 * calm * sus);
      for (const q of TURNS) run(o, (t) => (t < 1 ? q * o.turnRate : 0), o.speed, 0.12 * calm * sus);
      // Hostile: boost to a point ahead of us, i.e. try to cut us off (two leads).
      for (const lead of [0.5, 1.1]) {
        const tx = s.x + vx * lead, ty = s.y + vy * lead;
        run(o, (_t, x, y, h) => {
          let e = Math.atan2(ty - y, tx - x) - h;
          e = Math.atan2(Math.sin(e), Math.cos(e));
          if (Math.hypot(tx - x, ty - y) < 40) return 0;
          return Math.max(-o.turnRate, Math.min(o.turnRate, e / 0.1));
        }, o.boostSpeed, 0.5 * P.hostile * sus);
      }
    }
    // Where a known habit leads an opponent, its body will be: more likely than any of the general guesses.
    if (this.prey) for (const p of this.prey.tracks) {
      const no = ++this.stampNo, w = this.prey.params.dread * p.w, rad = p.o.r + s.r;
      for (let i = 0; i < p.n && (i + 1) * 0.1 < H; i++) this.stamp(p.X[i], p.Y[i], rad, Math.min(BINS - 1, Math.floor(((i + 1) * 0.1) / BIN)), w, no);
    }
    for (let b = 1; b < BINS; b++) {
      const a = b * M, p = a - M;
      for (let c = 0; c < M; c++) hazard[a + c] += hazard[p + c];
    }
  }

  private risk(x: number, y: number, t: number): number {
    const N = this.N, cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL);
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return 0;
    const b = Math.min(BINS - 1, Math.floor(t / BIN));
    return Math.min(1, this.hazard[(b * N + cy) * N + cx]);
  }

  /** Multi-source BFS: earliest time any visible opponent head can stand in a cell (bodies, ours included, block it). */
  private buildArrival(): void {
    const { s, N, arrive, dist, ownBlock, queue } = this;
    arrive.fill(1e9);
    const lanes = s.heads.map((o) => ({ c: this.cellOf(o.x, o.y), t: 0.1, v: o.boostSpeed })).filter((l) => l.c >= 0);
    // One flood per head, pruned by the best time so far (cheap: few heads, strong pruning).
    for (const l of lanes) {
      const dt = (CELL * 1.13) / l.v; // 4-connected steps overestimate diagonal distance; 1.13 ≈ mean path ratio / √2-bias
      let qh = 0, qt = 0;
      if (arrive[l.c] > 0) { arrive[l.c] = 0; queue[qt++] = l.c; }
      while (qh < qt) {
        const c = queue[qh++], t = arrive[c] + dt;
        if (t > 3.2) continue;
        const cx = c % N;
        for (let j = 0; j < 4; j++) {
          if ((j === 0 && cx === 0) || (j === 1 && cx === N - 1)) continue;
          const o = j === 0 ? c - 1 : j === 1 ? c + 1 : j === 2 ? c - N : c + N;
          if (o < 0 || o >= N * N || arrive[o] <= t) continue;
          // Bodies block (their own neck does not: allow cells close to the start).
          if ((dist[o] < 2 && t > 0.2) || ownBlock[o]) continue;
          if (qt >= queue.length) break;
          arrive[o] = t; queue[qt++] = o;
        }
      }
    }
  }

  private cellOf(x: number, y: number): number {
    const N = this.N, cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL);
    return cx < 0 || cy < 0 || cx >= N || cy >= N ? -1 : cy * N + cx;
  }

  private buildFood(): void {
    const { s, params: P, FN, GN, field } = this;
    this.words = (s.nFood + 31) >> 5;
    if (this.bits.length < this.cap * this.words) this.bits = new Int32Array(this.cap * (this.words + 4));
    if (this.fNext.length < s.nFood) { this.fNext = new Int32Array(s.fx.length); this.fEff = new Float64Array(s.fx.length); }
    this.fHead.fill(-1); field.fill(0);
    for (let i = 0; i < s.nFood; i++) {
      const x = s.fx[i], y = s.fy[i];
      const c = this.cellOf(x, y);
      const mine = Math.hypot(x - s.x, y - s.y) / s.cruise;
      this.fEff[i] = s.fv[i] * (c >= 0 && this.arrive[c] < mine ? P.contested : 1);
      const cx = Math.max(0, Math.min(FN - 1, Math.floor((x - this.ox) / FCELL))), cy = Math.max(0, Math.min(FN - 1, Math.floor((y - this.oy) / FCELL)));
      this.fNext[i] = this.fHead[cy * FN + cx]; this.fHead[cy * FN + cx] = i;
      // Unreachable-by-body food (inside a foreign body's surface) attracts nobody.
      if (c >= 0 && this.dist[c] < s.r * 0.5) continue;
      const gx = Math.max(0, Math.min(GN - 1, Math.floor((x - this.ox) / GCELL))), gy = Math.max(0, Math.min(GN - 1, Math.floor((y - this.oy) / GCELL)));
      field[gy * GN + gx] += this.fEff[i];
    }
    if (P.wFar > 0) { this.far.set(field); this.blur(this.far, P.farLen); }
    this.blur(field, P.fieldLen);
  }

  /** Separable exponential kernel exp(−(|dx| + |dy|) / len). */
  private blur(field: Float64Array, len: number): void {
    const { GN } = this, a = Math.exp(-GCELL / len), tmp = new Float64Array(GN);
    for (let pass = 0; pass < 2; pass++) {
      const st = pass ? GN : 1, ln = pass ? 1 : GN;
      for (let l = 0; l < GN; l++) {
        let acc = 0;
        for (let i = 0; i < GN; i++) { tmp[i] = acc * a; acc = acc * a + field[l * ln + i * st]; }
        acc = 0;
        for (let i = GN - 1; i >= 0; i--) { const v = field[l * ln + i * st]; field[l * ln + i * st] = v + tmp[i] + acc * a; acc = acc * a + v; }
      }
    }
  }

  private fieldAt(field: Float64Array, x: number, y: number): number {
    const { GN } = this;
    const gx = Math.max(0, Math.min(GN - 1.001, (x - this.ox) / GCELL - 0.5)), gy = Math.max(0, Math.min(GN - 1.001, (y - this.oy) / GCELL - 0.5));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, c = j * GN + i;
    return (field[c] * (1 - u) + field[c + 1] * u) * (1 - v) + (field[c + GN] * (1 - u) + field[c + GN + 1] * u) * v;
  }

  // ------------------------------------------------------------------ search
  /** Expands `parent` by one segment. Returns the new node, or −1 with this.deadTime set if it collides. */
  private deadTime = 0;
  private extend(parent: number, turn: number, boost: boolean, dur: number, root: number): number {
    const { s, params: P } = this;
    const id = this.n;
    let x = this.nx[parent], y = this.ny[parent], h = this.nh[parent], t = this.nt[parent];
    let food = this.nfood[parent], clear = this.nclear[parent], risk = this.nrisk[parent], bcost = this.nboost[parent];
    const prey = this.prey;
    let caught = this.nprey[parent], gain = 0;
    this.eatAt[id] = this.eatenLen;
    let eatN = 0, gone = 0, goneFar = 0;
    const { bits, words } = this, bw = id * words;
    for (let w = 0, pw = parent * words; w < words; w++) bits[bw + w] = bits[pw + w];
    const step0 = Math.round(t / DT), fNext = this.fNext, fx = s.fx, fy = s.fy, fr = s.fr;
    const safe = s.r + P.margin + CELL * 0.75;
    const om0 = turn * s.turnRate, steps = Math.round(dur / DT);
    for (let i = 0; i < steps; i++) {
      const b = boost && bcost < s.boostBudget;
      const v = b ? s.boost : s.cruise, om = b ? om0 * s.boostTurn : om0;
      const hm = h + om * DT * 0.5, k = v * DT;
      const px = x, py = y;
      x += Math.cos(hm) * k; y += Math.sin(hm) * k; h += om * DT; t += DT;
      if (b) bcost += s.boostCost * DT;
      // Cell centres carry exact distances: skip the precise query where the whole cell is clear of the margin.
      const ccx = Math.floor((x - this.ox) / CELL), ccy = Math.floor((y - this.oy) / CELL);
      const open = ccx >= 0 && ccy >= 0 && ccx < this.N && ccy < this.N && this.dist[ccy * this.N + ccx] > safe && s.wallDist(x, y) > safe;
      const d = open ? P.margin : this.bodyDist(x, y, t) - s.r;
      if (d <= 0.5) { this.deadTime = t; this.eatenLen = this.eatAt[id]; return -1; }
      if (d < P.margin) { const q = 1 - d / P.margin; clear += q * q * DT; }
      const rk = this.risk(x, y, t) * this.expRisk[step0 + i + 1];
      if (rk > risk) risk = rk;
      if (prey) { gain += prey.gain(x, y, t, caught); caught = prey.hits; }
      // food swept by the mouth
      const lim0 = s.r + s.eatReach, FN = this.FN;
      const m = lim0 + 10, dx = x - px, dy = y - py, l2 = dx * dx + dy * dy;
      const cx0 = Math.max(0, Math.floor((Math.min(px, x) - m - this.ox) / FCELL)), cx1 = Math.min(FN - 1, Math.floor((Math.max(px, x) + m - this.ox) / FCELL));
      const cy0 = Math.max(0, Math.floor((Math.min(py, y) - m - this.oy) / FCELL)), cy1 = Math.min(FN - 1, Math.floor((Math.max(py, y) + m - this.oy) / FCELL));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        for (let f = this.fHead[cy * FN + cx]; f >= 0; f = fNext[f]) {
          const ex = px + dx * 0.5 - fx[f], ey = py + dy * 0.5 - fy[f], lim = lim0 + fr[f];
          if (ex > lim + k || ex < -lim - k || ey > lim + k || ey < -lim - k) continue;
          let u = ((fx[f] - px) * dx + (fy[f] - py) * dy) / l2;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const gx = px + u * dx - fx[f], gy = py + u * dy - fy[f];
          if (gx * gx + gy * gy >= lim * lim) continue;
          const w = bw + (f >> 5), bit = 1 << (f & 31);
          if (bits[w] & bit) continue;
          bits[w] |= bit;
          if (this.eatenLen === this.eaten.length) { const g = new Int32Array(this.eaten.length * 2); g.set(this.eaten); this.eaten = g; }
          this.eaten[this.eatenLen++] = f; eatN++;
          food += this.fEff[f] * this.expFood[step0 + i + 1];
        }
      }
    }
    this.n++;
    this.eatN[id] = eatN;
    this.nx[id] = x; this.ny[id] = y; this.nh[id] = h; this.nt[id] = t; this.nturn[id] = turn; this.nb[id] = boost ? 1 : 0; this.nparent[id] = parent; this.nroot[id] = root;
    this.nfood[id] = food; this.nclear[id] = clear; this.nrisk[id] = risk; this.nboost[id] = bcost;
    const lx = x + Math.cos(h) * P.lead, ly = y + Math.sin(h) * P.lead;
    // The food field must not promise pellets this plan already ate.
    for (let p = id; p >= 0; p = this.nparent[p]) {
      for (let j = 0; j < this.eatN[p]; j++) {
        const f = this.eaten[this.eatAt[p] + j];
        const q = (Math.abs(fx[f] - lx) + Math.abs(fy[f] - ly)) >> 2;
        gone += this.fEff[f] * this.expField[q];
        if (P.wFar > 0) goneFar += this.fEff[f] * this.expFar[q];
      }
    }
    const wall = s.wallDist(x, y);
    const near = P.wField * Math.max(0, this.fieldAt(this.field, lx, ly) - gone), far = P.wFar > 0 ? P.wFar * Math.max(0, this.fieldAt(this.far, lx, ly) - goneFar) : 0;
    const field = (near + far) * this.expFood[step0 + steps] - (wall < 120 ? P.wWall * (1 - wall / 120) : 0);
    this.nprey[id] = caught;
    const kills = (parent > 0 ? this.nkill[parent] : 0) + gain, hunt = kills + (P.wHunt > 0 ? P.wHunt * this.huntAt(x, y, t) : 0) + (prey ? prey.pull(x, y, t) : 0);
    this.nkill[id] = kills;
    this.nfield[id] = field;
    this.nhunt[id] = hunt;
    this.nscore[id] = food + field + hunt - P.wClear * clear - P.wRisk * (200 + s.length) * risk - P.wBoost * bcost;
    return id;
  }

  /** 0 … 1: how close (x, y) at time t is to the spot an opponent is about to pass (best opponent counts). */
  private huntAt(x: number, y: number, t: number): number {
    const P = this.params;
    let best = 1e9;
    for (const o of this.s.heads) {
      const k = o.speed * (t + P.huntLead), dx = o.x + Math.cos(o.heading) * k - x, dy = o.y + Math.sin(o.heading) * k - y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return best < 1e9 ? Math.exp(-Math.sqrt(best) / P.huntLen) : 0;
  }

  /** Free territory (cells, capped) reachable from a leaf before any opponent. */
  private territory(leaf: number, need: number): number {
    const { s, N, dist, arrive, queue, seen } = this;
    const c0 = this.cellOf(this.nx[leaf], this.ny[leaf]);
    if (c0 < 0) return need;
    const no = ++this.seenNo, t0 = this.nt[leaf], dt = (CELL * 1.13) / s.cruise;
    let qh = 0, qt = 0, level = qt, t = t0;
    queue[qt++] = c0; seen[c0] = no; level = qt;
    while (qh < qt && qt < need) {
      if (qh === level) { level = qt; t += dt; }
      const c = queue[qh++], cx = c % N;
      for (let j = 0; j < 4; j++) {
        if ((j === 0 && cx === 0) || (j === 1 && cx === N - 1)) return need; // leaves the visible area: open
        const o = j === 0 ? c - 1 : j === 1 ? c + 1 : j === 2 ? c - N : c + N;
        if (o < 0 || o >= N * N) return need;
        if (seen[o] === no) continue;
        seen[o] = no;
        const k = this.near[o];
        if (dist[o] < s.r + 2 && !(k >= 0 && s.expiry[k] < t)) continue;
        if (arrive[o] < t) continue;
        const wx = this.ox + ((o % N) + 0.5) * CELL, wy = this.oy + (Math.floor(o / N) + 0.5) * CELL;
        if (s.wallDist(wx, wy) < s.r + 2) continue;
        queue[qt++] = o;
      }
    }
    return Math.min(need, qt);
  }

  private wallAt = new Float32Array(0); private wallNo = new Int32Array(0); private wallStamp = 0;
  /** How much of the nearby opponents' room the plan (plus every body already there) closes off, in units of length. */
  private trapValue(leaf: number): number {
    const { s, params: P, N, dist, near, ownBlock, queue, seen } = this;
    if (P.wTrap <= 0 || !s.heads.length) return 0;
    if (this.wallAt.length !== N * N) { this.wallAt = new Float32Array(N * N); this.wallNo = new Int32Array(N * N); this.wallStamp = 0; }
    const { wallAt, wallNo } = this, need = Math.round(P.trapNeed), m = this.samplePlan(leaf), M = N * N;
    let v = 0;
    for (const o of s.heads) {
      if (Math.hypot(o.x - s.x, o.y - s.y) > 360) continue;
      const c0 = this.cellOf(o.x, o.y);
      if (c0 < 0) continue;
      // Cells our body will cover, with the time from which it does.
      const no = ++this.wallStamp, R = o.r + s.r, k = Math.ceil(R / CELL);
      for (let i = 0; i < m; i++) {
        const gx = Math.floor((this.pathX[i] - this.ox) / CELL), gy = Math.floor((this.pathY[i] - this.oy) / CELL);
        for (let cy = Math.max(0, gy - k); cy <= Math.min(N - 1, gy + k); cy++) for (let cx = Math.max(0, gx - k); cx <= Math.min(N - 1, gx + k); cx++) {
          const dx = this.ox + (cx + 0.5) * CELL - this.pathX[i], dy = this.oy + (cy + 0.5) * CELL - this.pathY[i], c = cy * N + cx;
          if (dx * dx + dy * dy < R * R && wallNo[c] !== no) { wallNo[c] = no; wallAt[c] = i * ApexPlanner.ESC_DT; }
        }
      }
      const mark = ++this.seenNo, dt = (CELL * 1.13) / o.speed;
      let qh = 0, qt = 0, level = 1, t = 0, open = false;
      queue[qt++] = c0; seen[c0] = mark;
      while (qh < qt && qt < need && !open) {
        if (qh === level) { level = qt; t += dt; }
        const c = queue[qh++], cx = c % N;
        for (let j = 0; j < 4; j++) {
          const n = j === 0 ? c - 1 : j === 1 ? c + 1 : j === 2 ? c - N : c + N;
          if ((j === 0 && cx === 0) || (j === 1 && cx === N - 1) || n < 0 || n >= M) { open = true; break; }
          if (seen[n] === mark) continue;
          seen[n] = mark;
          const q = near[n];
          if (dist[n] < o.r && q >= 0 && s.owner[q] !== o.id && s.expiry[q] >= t) continue;
          if (ownBlock[n] || (wallNo[n] === no && wallAt[n] <= t + dt)) continue;
          if (s.wallDist(this.ox + ((n % N) + 0.5) * CELL, this.oy + (Math.floor(n / N) + 0.5) * CELL) < o.r) continue;
          queue[qt++] = n;
        }
      }
      const shut = open ? 0 : 1 - Math.min(need, qt) / need;
      v += (Math.min(900, s.deathDrop * o.length) + P.bounty) * shut * shut;
    }
    return P.wTrap * v;
  }

  /** Per duel opponent: until when a cell is blocked for its head (bodies already there), and from when our plan blocks it. */
  private rivals: { o: SceneHead; until: Float32Array; from: Float32Array; no: Int32Array }[] = [];
  private rivalPool: { until: Float32Array; from: Float32Array; no: Int32Array }[] = [];
  private rivalNo = 0;
  private buildRivals(): void {
    const { s, N } = this, M = N * N;
    this.rivals = [];
    if (this.params.wDuel <= 0) return;
    const close = s.heads.filter((o) => Math.hypot(o.x - s.x, o.y - s.y) < 440).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, 3);
    close.forEach((o, i) => {
      let g = this.rivalPool[i];
      if (!g || g.until.length !== M) g = this.rivalPool[i] = { until: new Float32Array(M), from: new Float32Array(M), no: new Int32Array(M) };
      g.until.fill(0);
      const hr = o.headR ?? o.r;
      for (let k = 0; k < s.nSeg; k++) {
        if (s.owner[k] === o.id) continue;
        const R = hr + s.sr[k], e = s.expiry[k];
        const x0 = Math.max(0, Math.floor((Math.min(s.ax[k], s.bx[k]) - R - this.ox) / CELL)), x1 = Math.min(N - 1, Math.floor((Math.max(s.ax[k], s.bx[k]) + R - this.ox) / CELL));
        const y0 = Math.max(0, Math.floor((Math.min(s.ay[k], s.by[k]) - R - this.oy) / CELL)), y1 = Math.min(N - 1, Math.floor((Math.max(s.ay[k], s.by[k]) + R - this.oy) / CELL));
        for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
          const c = cy * N + cx;
          if (g.until[c] < e && this.segDist(k, this.ox + (cx + 0.5) * CELL, this.oy + (cy + 0.5) * CELL) < hr) g.until[c] = e;
        }
      }
      this.rivals.push({ o, ...g });
    });
  }

  /** How far ahead (steps of ESC_DT) the simulated opponents look: careless, ordinary, careful. */
  private static readonly WITS = [4, 8, 13];
  /**
   * Expected gain from opponents that die although they react: each of them is played forward against this plan, seeing
   * at every moment only what is already there, and turns to the clearest side whenever its way ahead is blocked.
   */
  private duelValue(leaf: number): number {
    const { s, N, params: P } = this, dt = ApexPlanner.ESC_DT;
    if (!this.rivals.length) return 0;
    const m = this.samplePlan(leaf), X = this.pathX, Y = this.pathY;
    let v = 0;
    for (const { o, until, from, no } of this.rivals) {
      const mark = ++this.rivalNo, R = o.hitR ?? o.r + s.r, k = Math.ceil(R / CELL);
      for (let i = 0; i < m; i++) {
        const gx = Math.floor((X[i] - this.ox) / CELL), gy = Math.floor((Y[i] - this.oy) / CELL);
        for (let cy = Math.max(0, gy - k); cy <= Math.min(N - 1, gy + k); cy++) for (let cx = Math.max(0, gx - k); cx <= Math.min(N - 1, gx + k); cx++) {
          const dx = this.ox + (cx + 0.5) * CELL - X[i], dy = this.oy + (cy + 0.5) * CELL - Y[i], c = cy * N + cx;
          if (dx * dx + dy * dy < R * R && no[c] !== mark) { no[c] = mark; from[c] = i * dt; }
        }
      }
      const hr = o.headR ?? o.r;
      /** Blocked at time t, as known at time `now`. */
      const hit = (x: number, y: number, t: number, now: number) => {
        if (s.wallDist(x, y) < hr) return true;
        const cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL);
        if (cx < 0 || cy < 0 || cx >= N || cy >= N) return false;
        const c = cy * N + cx;
        return until[c] > t || (no[c] === mark && from[c] <= now);
      };
      const step = o.speed * dt, steps = m + 4;
      let gain = 0;
      for (const wit of ApexPlanner.WITS) {
        let x = o.x, y = o.y, h = o.heading, dead = -1, turn = 0;
        for (let i = 0; i < steps; i++) {
          const t = (i + 1) * dt;
          if (i % 2 === 0) {
            let bestFree = -1;
            for (const q of ApexPlanner.DODGE) {
              let ax = x, ay = y, ah = h, free = 0;
              for (; free < wit; free++) {
                if (free < 7) ah += q * o.turnRate * dt;
                ax += Math.cos(ah) * step; ay += Math.sin(ah) * step;
                if (hit(ax, ay, t + free * dt, i * dt)) break;
              }
              if (free > bestFree) { bestFree = free; turn = q; }
              if (free === wit) break;
            }
          }
          h += turn * o.turnRate * dt;
          x += Math.cos(h) * step; y += Math.sin(h) * step;
          if (hit(x, y, t, t)) { dead = t; break; }
        }
        if (dead > 0) gain += Math.exp(-dead / 3);
      }
      v += (gain / ApexPlanner.WITS.length) * (Math.min(900, s.deathDrop * o.length) + P.bounty);
    }
    return P.wDuel * v;
  }
  /** Order in which a simulated opponent tries its turns (straight on if it can). */
  private static readonly DODGE = [0, 0.5, -0.5, 1, -1];

  // Escape manoeuvres of nearby opponents: [opponent][manoeuvre] = sampled positions until blocked by existing bodies.
  private escapes: { o: SceneHead; free: number; paths: Float64Array[] }[] = [];
  private static readonly ESC_DT = 0.1;
  private buildEscapes(): void {
    const { s } = this;
    this.escapes = [];
    for (const o of s.heads) {
      if (Math.hypot(o.x - s.x, o.y - s.y) > 320) continue;
      const paths: Float64Array[] = [], headR = o.headR ?? o.r;
      const M = 16;
      for (const q of TURNS) {
        let x = o.x, y = o.y, h = o.heading, ok = true;
        const p = new Float64Array(M * 2);
        for (let i = 0; i < M && ok; i++) {
          const t = (i + 1) * ApexPlanner.ESC_DT;
          if (i < 9) h += q * o.turnRate * ApexPlanner.ESC_DT;
          x += Math.cos(h) * o.speed * ApexPlanner.ESC_DT; y += Math.sin(h) * o.speed * ApexPlanner.ESC_DT;
          p[2 * i] = x; p[2 * i + 1] = y;
          if (s.wallDist(x, y) < headR) ok = false;
          for (let k = 0; ok && k < s.nSeg; k++) {
            if (s.owner[k] === o.id || s.expiry[k] < t) continue;
            const mx = s.ax[k] - x, my = s.ay[k] - y;
            if (mx * mx + my * my < 6400 && this.segDist(k, x, y) < headR) ok = false;
          }
        }
        if (ok) paths.push(p);
      }
      if (paths.length) this.escapes.push({ o, free: paths.length / TURNS.length, paths });
    }
  }

  private pathX = new Float64Array(64); private pathY = new Float64Array(64);
  /** Samples the plan ending in `leaf` every ESC_DT seconds; returns the number of samples. */
  private samplePlan(leaf: number): number {
    const chain: number[] = [];
    for (let p = leaf; p > 0; p = this.nparent[p]) chain.push(p);
    const { s } = this, dt = ApexPlanner.ESC_DT;
    let m = 0, x = this.nx[0], y = this.ny[0], h = this.nh[0], spent = this.nboost[0];
    for (; m < this.preX.length; m++) { this.pathX[m] = this.preX[m]; this.pathY[m] = this.preY[m]; }
    for (let i = chain.length - 1; i >= 0; i--) {
      const p = chain[i], om0 = this.nturn[p] * s.turnRate, steps = Math.round((this.nt[p] - this.nt[this.nparent[p]]) / dt);
      for (let j = 0; j < steps && m < 64; j++) {
        const b = this.nb[p] === 1 && spent < s.boostBudget;
        if (b) spent += s.boostCost * dt;
        const om = b ? om0 * s.boostTurn : om0, hm = h + om * dt * 0.5, k = (b ? s.boost : s.cruise) * dt;
        x += Math.cos(hm) * k; y += Math.sin(hm) * k; h += om * dt;
        this.pathX[m] = x; this.pathY[m++] = y;
      }
    }
    return m;
  }

  /** Expected gain (u) from opponents whose remaining escape manoeuvres this plan cuts off. */
  private killValue(leaf: number): number {
    if (!this.escapes.length || this.params.wKill <= 0) return 0;
    const { s, pathX: X, pathY: Y } = this;
    const m = this.samplePlan(leaf);
    let v = 0;
    for (const e of this.escapes) {
      let open = 0;
      const lim = (e.o.hitR ?? e.o.r + s.r) ** 2;
      for (const p of e.paths) {
        let blocked = false;
        for (let i = 0; i < p.length / 2 && !blocked; i++) {
          // Our body covers plan samples 0 … i (time i·dt, one sample behind the opponent's clock).
          for (let j = Math.min(i, m - 1); j >= 0; j--) {
            const dx = X[j] - p[2 * i], dy = Y[j] - p[2 * i + 1];
            if (dx * dx + dy * dy < lim) { blocked = true; break; }
          }
        }
        if (!blocked) open++;
      }
      const f1 = open / TURNS.length, drop = Math.min(900, s.deathDrop * e.o.length) + this.params.bounty;
      v += drop * (open === 0 ? 1 : 0.3 * (e.free - f1));
    }
    return this.params.wKill * v;
  }

  /** Head positions every ESC_DT seconds while committed commands run (index 0 = now). */
  private preX: number[] = []; private preY: number[] = [];
  /** Moves the root to where the head will be when the new action takes effect, and eats the pellets on the way. */
  private commit(cmds: ApexCommitted[]): void {
    const { s } = this, lim0 = s.r + s.eatReach, T = 1 / 30;
    let x = s.x, y = s.y, h = s.heading, t = 0, spent = 0;
    this.preX = [x]; this.preY = [y];
    for (const c of cmds) {
      const steps = Math.max(1, Math.round(c.seconds / T)), dt = c.seconds / steps, om0 = c.turn * s.turnRate;
      for (let i = 0; i < steps; i++) {
        const b = c.boost && spent < s.boostBudget, om = b ? om0 * s.boostTurn : om0, hm = h + om * dt * 0.5, k = (b ? s.boost : s.cruise) * dt;
        if (b) spent += s.boostCost * dt;
        x += Math.cos(hm) * k; y += Math.sin(hm) * k; h += om * dt; t += dt;
        if (t >= this.preX.length * ApexPlanner.ESC_DT - 1e-9) { this.preX.push(x); this.preY.push(y); }
        for (let f = 0; f < s.nFood; f++) {
          const dx = s.fx[f] - x, dy = s.fy[f] - y, lim = lim0 + s.fr[f], w = f >> 5, bit = 1 << (f & 31);
          if (dx * dx + dy * dy >= lim * lim || this.bits[w] & bit) continue;
          this.bits[w] |= bit;
          this.eaten[this.eatenLen++] = f; this.eatN[0]++;
        }
      }
    }
    this.nx[0] = x; this.ny[0] = y; this.nh[0] = h; this.nt[0] = t; this.nboost[0] = spent;
  }

  plan(scene: Scene, prevTurn = 0, committed: ApexCommitted[] = []): ApexPlan {
    this.s = scene;
    const s = scene, { budget: B, params: P } = this;
    this.alloc(s.view);
    this.ox = s.x - s.view; this.oy = s.y - s.view;
    this.buildObstacles();
    this.prey?.build(s, this.N, this.ox, this.oy, this.decisionDt);
    this.buildHazard();
    this.buildArrival();
    this.buildFood();
    this.buildEscapes(); this.buildRivals();
    this.nprey[0] = 0;
    this.eatenLen = 0; this.n = 1;
    this.bits.fill(0, 0, this.words);
    this.nx[0] = s.x; this.ny[0] = s.y; this.nh[0] = s.heading; this.nt[0] = 0; this.nparent[0] = -1; this.eatN[0] = 0; this.eatAt[0] = 0;
    this.nfood[0] = this.nclear[0] = this.nrisk[0] = this.nboost[0] = 0;
    this.commit(committed);
    const cands: ApexCandidate[] = [];
    let beam: number[] = [];
    for (let i = 0; i < ROOT_TURNS.length; i++) for (let b = 0; b < (s.canBoost ? 2 : 1); b++) {
      const root = cands.length;
      const c: ApexCandidate = { turn: ROOT_TURNS[i], boost: b === 1, total: -Infinity, food: 0, clearance: 0, risk: 0, boostCost: 0, field: 0, space: 0, kill: 0, dead: true, pruned: false, deadTime: 0, leaf: -1 };
      cands.push(c);
      const id = this.extend(0, c.turn, c.boost, B.segments[0], root);
      if (id < 0) c.deadTime = this.deadTime; else beam.push(id);
    }
    let reached = false;
    const dropped = new Set<ApexCandidate>();
    const quota = Math.max(3, Math.ceil(B.beam / 5));
    const perRoot = new Int32Array(cands.length);
    const bins = new Set<number>();
    for (let d = 1; d < B.segments.length && beam.length; d++) {
      const kids: number[] = [];
      const last = d === B.segments.length - 1;
      for (const p of beam) {
        const root = this.nroot[p];
        for (const turn of TURNS) for (let b = 0; b < (s.canBoost ? 2 : 1); b++) {
          const id = this.extend(p, turn, b === 1, B.segments[d], root);
          if (id < 0) { if (this.deadTime > cands[root].deadTime) cands[root].deadTime = this.deadTime; } else kids.push(id);
        }
      }
      if (!kids.length) {
        // Every plan dies within this segment: keep the previous layer (best chance to find a way out next decision).
        for (const p of beam) cands[this.nroot[p]].deadTime = Math.max(cands[this.nroot[p]].deadTime, this.nt[p]);
        beam = [];
        break;
      }
      kids.sort((a, b) => this.nscore[b] - this.nscore[a] || a - b);
      reached = last;
      // Best surviving plan per root action so far (kids are sorted): shown for roots the beam drops, never selected.
      for (const c of cands) c.pruned = false;
      for (const k of kids) { const c = cands[this.nroot[k]]; if (!c.pruned) { c.pruned = true; c.leaf = k; } }
      for (const c of dropped) c.pruned = true;
      perRoot.fill(0); bins.clear();
      beam = [];
      const width = last ? B.leaves : B.beam, q = last ? Math.max(2, Math.ceil(B.leaves / 4)) : quota;
      for (const k of kids) {
        if (beam.length >= width) break;
        const root = this.nroot[k];
        if (perRoot[root] >= q) continue;
        const key = (((Math.floor((this.nx[k] - this.ox) / 18) * 512 + Math.floor((this.ny[k] - this.oy) / 18)) * 16 + (((Math.round(this.nh[k] / 0.4) % 16) + 16) % 16)) * 2 + this.nb[k]);
        if (bins.has(key)) continue;
        bins.add(key); perRoot[root]++; beam.push(k);
      }
      for (const k of kids) if (!perRoot[this.nroot[k]]) dropped.add(cands[this.nroot[k]]);
    }
    const need = Math.min(this.N * this.N / 3, Math.round(P.spaceNeed * (s.r / 12) ** P.spaceGrow));
    for (const leaf of beam) {
      const c = cands[this.nroot[leaf]];
      const room = this.territory(leaf, need) / need;
      const space = P.wSpace * (200 + s.length) * (1 - room) * (1 - room), kill = this.killValue(leaf) + this.trapValue(leaf) + this.duelValue(leaf);
      const total = this.nscore[leaf] - space + kill;
      if (reached && (c.dead || total > c.total)) {
        Object.assign(c, { dead: false, pruned: false, total, food: this.nfood[leaf], field: this.nfield[leaf], clearance: P.wClear * this.nclear[leaf],
          risk: P.wRisk * (200 + s.length) * this.nrisk[leaf], boostCost: P.wBoost * this.nboost[leaf], space, kill: kill + this.nhunt[leaf], leaf });
      }
    }
    for (const c of cands) {
      if (!c.pruned || !c.dead) continue;
      const l = c.leaf;
      Object.assign(c, { food: this.nfood[l], field: this.nfield[l], clearance: P.wClear * this.nclear[l], risk: P.wRisk * (200 + s.length) * this.nrisk[l], boostCost: P.wBoost * this.nboost[l], total: this.nscore[l] });
    }
    let best = 0;
    const value = (c: ApexCandidate) => (c.dead ? -1e9 + c.deadTime * 1e6 : c.total) - 0.02 * Math.abs(c.turn - prevTurn);
    for (let i = 1; i < cands.length; i++) if (value(cands[i]) > value(cands[best])) best = i;
    return { turn: cands[best].turn, boost: cands[best].boost, best, candidates: cands };
  }

  /** Obstacle and hazard maps only (no search), for policies that steer by themselves. */
  observe(scene: Scene, committed: ApexCommitted[] = []): void {
    this.s = scene;
    this.alloc(scene.view);
    this.ox = scene.x - scene.view; this.oy = scene.y - scene.view;
    this.buildObstacles(); this.buildHazard();
    this.eatenLen = 0; this.n = 1; this.nt[0] = 0; this.nboost[0] = 0; this.eatN[0] = 0;
    const food = scene.nFood; scene.nFood = 0;
    this.commit(committed);
    scene.nFood = food;
  }

  /** Circling at `turn` for `seconds` (default: one full circle) from the root: tightest gap (u) and highest crossing risk on the way. */
  circle(turn: number, seconds = (2 * Math.PI) / (Math.abs(turn) * this.s.turnRate)): { room: number; risk: number } {
    const s = this.s, om = turn * s.turnRate, steps = Math.ceil(seconds / DT);
    let x = this.nx[0], y = this.ny[0], h = this.nh[0], room = FAR, risk = 0;
    for (let i = 0; i < steps; i++) {
      x += Math.cos(h + om * DT * 0.5) * s.cruise * DT; y += Math.sin(h + om * DT * 0.5) * s.cruise * DT; h += om * DT;
      const t = this.nt[0] + (i + 1) * DT;
      room = Math.min(room, this.bodyDist(x, y, t) - s.r); risk = Math.max(risk, this.risk(x, y, t));
    }
    return { room, risk };
  }

  /** Predicted head position when the planned action takes effect (= the current position without latency). */
  get root(): { x: number; y: number } {
    return { x: this.nx[0], y: this.ny[0] };
  }

  /** Head positions along a candidate's best plan (for overlays), valid until the next plan() call. */
  pathOf(c: ApexCandidate): [number, number][] {
    if (c.leaf < 0) return [[this.s.x, this.s.y]];
    const m = this.samplePlan(c.leaf);
    return Array.from({ length: m }, (_, i) => [this.pathX[i], this.pathY[i]] as [number, number]);
  }
}
