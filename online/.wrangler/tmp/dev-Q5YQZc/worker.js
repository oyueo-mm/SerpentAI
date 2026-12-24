var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/worker.ts
import { DurableObject } from "cloudflare:workers";

// ../src/ai/apex/planner.ts
var BASE_APEX = {
  foodTau: 3,
  wField: 0.25,
  fieldLen: 120,
  wFar: 0,
  farLen: 300,
  lead: 0,
  contested: 0.5,
  margin: 18,
  wClear: 40,
  wRisk: 0.5,
  riskTau: 1.2,
  hostile: 0.2,
  wBoost: 1,
  wSpace: 0.6,
  spaceNeed: 160,
  spaceGrow: 0,
  wKill: 0.5,
  wWall: 20
};
var DEFAULT_APEX = {
  ...BASE_APEX,
  foodTau: 10,
  wField: 1.2,
  fieldLen: 90,
  contested: 1,
  margin: 10,
  wRisk: 0.3,
  wBoost: 2,
  wKill: 1.5
};
var DEFAULT_BUDGET = { beam: 36, leaves: 14, segments: [0.2, 0.2, 0.3, 0.3, 0.4, 0.5, 0.5] };
var ROOT_TURNS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
var TURNS = [-1, -0.5, 0, 0.5, 1];
var CELL = 12;
var DT = 1 / 15;
var BIN = 0.2;
var BINS = 14;
var FCELL = 48;
var GCELL = 40;
var FAR = 200;
var ApexPlanner = class _ApexPlanner {
  constructor(params = DEFAULT_APEX, budget = DEFAULT_BUDGET) {
    this.params = params;
    this.budget = budget;
    this.expField = Float64Array.from({ length: 1024 }, (_, i) => Math.exp(-4 * i / params.fieldLen));
    this.expFar = Float64Array.from({ length: 1024 }, (_, i) => Math.exp(-4 * i / params.farLen));
    this.expFood = Float64Array.from({ length: 128 }, (_, i) => Math.exp(-i * DT / params.foodTau));
    this.expRisk = Float64Array.from({ length: 128 }, (_, i) => Math.exp(-i * DT / params.riskTau));
  }
  params;
  budget;
  static {
    __name(this, "ApexPlanner");
  }
  N = 0;
  near = new Int32Array(0);
  dist = new Float32Array(0);
  hazard = new Float32Array(0);
  stampId = new Int32Array(0);
  stampNo = 0;
  arrive = new Float32Array(0);
  ownBlock = new Uint8Array(0);
  queue = new Int32Array(0);
  seen = new Int32Array(0);
  seenNo = 0;
  ox = 0;
  oy = 0;
  FN = 0;
  fHead = new Int32Array(0);
  fNext = new Int32Array(1024);
  fEff = new Float64Array(1024);
  GN = 0;
  field = new Float64Array(0);
  far = new Float64Array(0);
  // node pool
  cap = 0;
  n = 0;
  nx;
  ny;
  nh;
  nt;
  nscore;
  nfood;
  nclear;
  nrisk;
  nboost;
  nfield;
  nturn;
  nroot;
  nparent;
  nb;
  eatAt;
  eatN;
  eaten = new Int32Array(4096);
  eatenLen = 0;
  /** Per-node bitset of eaten pellets. */
  bits = new Int32Array(0);
  words = 0;
  /** Lookup tables: exp(−4i / fieldLen), and per plan step exp(−t / foodTau), exp(−t / riskTau). */
  expField;
  expFar;
  expFood;
  expRisk;
  s;
  // ------------------------------------------------------------------ maps
  alloc(view) {
    const N = Math.ceil(2 * view / CELL);
    if (N !== this.N) {
      this.N = N;
      const M = N * N;
      this.near = new Int32Array(M);
      this.dist = new Float32Array(M);
      this.hazard = new Float32Array(M * BINS);
      this.stampId = new Int32Array(M);
      this.arrive = new Float32Array(M);
      this.ownBlock = new Uint8Array(M);
      this.queue = new Int32Array(M * 4);
      this.seen = new Int32Array(M);
      this.stampNo = 0;
      this.seenNo = 0;
      this.FN = Math.ceil(2 * view / FCELL);
      this.fHead = new Int32Array(this.FN * this.FN);
      this.GN = Math.ceil(2 * view / GCELL);
      this.field = new Float64Array(this.GN * this.GN);
      this.far = new Float64Array(this.GN * this.GN);
    }
    const cap = 1 + 18 + this.budget.beam * 10 * this.budget.segments.length + 64;
    if (cap > this.cap) {
      this.cap = cap;
      const f = /* @__PURE__ */ __name(() => new Float64Array(cap), "f"), i = /* @__PURE__ */ __name(() => new Int32Array(cap), "i");
      this.nx = f();
      this.ny = f();
      this.nh = f();
      this.nt = f();
      this.nscore = f();
      this.nfood = f();
      this.nclear = f();
      this.nrisk = f();
      this.nboost = f();
      this.nfield = f();
      this.nturn = f();
      this.nroot = i();
      this.nparent = i();
      this.nb = new Uint8Array(cap);
      this.eatAt = i();
      this.eatN = i();
    }
  }
  segDist(k, x, y) {
    const s = this.s, ax = s.ax[k], ay = s.ay[k], dx = s.bx[k] - ax, dy = s.by[k] - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * dx - x, cy = ay + t * dy - y;
    return Math.sqrt(cx * cx + cy * cy) - s.sr[k];
  }
  buildObstacles() {
    const { s, N, near, dist } = this;
    near.fill(-1);
    dist.fill(FAR);
    this.ownBlock.fill(0);
    for (let k = 0; k < s.nSeg; k++) {
      const len = Math.hypot(s.bx[k] - s.ax[k], s.by[k] - s.ay[k]), m = Math.max(1, Math.ceil(len / (CELL * 0.8)));
      const own = s.owner[k] === s.id;
      for (let j = 0; j <= m; j++) {
        const cx = Math.floor((s.ax[k] + (s.bx[k] - s.ax[k]) * j / m - this.ox) / CELL), cy = Math.floor((s.ay[k] + (s.by[k] - s.ay[k]) * j / m - this.oy) / CELL);
        if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
        const c = cy * N + cx;
        if (own) {
          this.ownBlock[c] = 1;
          continue;
        }
        const d = this.segDist(k, this.ox + (cx + 0.5) * CELL, this.oy + (cy + 0.5) * CELL);
        if (near[c] < 0 || d < dist[c]) {
          near[c] = k;
          dist[c] = d;
        }
      }
    }
    const relax = /* @__PURE__ */ __name((c, x, y, o) => {
      const k = near[o];
      if (k < 0 || k === near[c] || dist[o] - CELL * 1.5 > dist[c]) return;
      const d = this.segDist(k, x, y);
      if (d < dist[c]) {
        dist[c] = d;
        near[c] = k;
      }
    }, "relax");
    for (let cy = 0; cy < N; cy++) {
      const y = this.oy + (cy + 0.5) * CELL;
      for (let cx = 0; cx < N; cx++) {
        const c = cy * N + cx, x = this.ox + (cx + 0.5) * CELL;
        if (cx > 0) relax(c, x, y, c - 1);
        if (cy > 0) {
          relax(c, x, y, c - N);
          if (cx > 0) relax(c, x, y, c - N - 1);
          if (cx < N - 1) relax(c, x, y, c - N + 1);
        }
      }
      for (let cx = N - 2; cx >= 0; cx--) relax(cy * N + cx, this.ox + (cx + 0.5) * CELL, y, cy * N + cx + 1);
    }
    for (let cy = N - 1; cy >= 0; cy--) {
      const y = this.oy + (cy + 0.5) * CELL;
      for (let cx = N - 1; cx >= 0; cx--) {
        const c = cy * N + cx, x = this.ox + (cx + 0.5) * CELL;
        if (cx < N - 1) relax(c, x, y, c + 1);
        if (cy < N - 1) {
          relax(c, x, y, c + N);
          if (cx > 0) relax(c, x, y, c + N - 1);
          if (cx < N - 1) relax(c, x, y, c + N + 1);
        }
      }
      for (let cx = 1; cx < N; cx++) relax(cy * N + cx, this.ox + (cx + 0.5) * CELL, y, cy * N + cx - 1);
    }
  }
  /** Distance (u) from a point to the nearest foreign body surface or wall at time t, capped at FAR. */
  bodyDist(x, y, t) {
    const { s, N, near } = this;
    let best = Math.min(FAR, s.wallDist(x, y));
    const gx = Math.floor((x - this.ox) / CELL - 0.5), gy = Math.floor((y - this.oy) / CELL - 0.5);
    let p0 = -1, p1 = -1, p2 = -1;
    for (let j = 0; j < 4; j++) {
      const cx = gx + (j & 1), cy = gy + (j >> 1);
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
      let k = near[cy * N + cx];
      if (k < 0 || k === p0 || k === p1 || k === p2) continue;
      p2 = p1;
      p1 = p0;
      p0 = k;
      if (s.expiry[k] + 0.12 < t) {
        const o = s.owner[k];
        while (k + 1 < s.nSeg && s.owner[k + 1] === o && s.expiry[k] + 0.12 < t) k++;
      }
      const d = this.segDist(k, x, y);
      if (d < best) best = d;
    }
    return best;
  }
  stamp(x, y, rad, bin, w, no) {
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
        if (dx * dx + dy * dy < r2) {
          stampId[c] = no;
          hazard[bin * M + c] += w;
        }
      }
    }
  }
  buildHazard() {
    const { s, N, hazard, params: P } = this, M = N * N;
    hazard.fill(0);
    const H = BINS * BIN;
    const run = /* @__PURE__ */ __name((o, omega, v, w) => {
      const no = ++this.stampNo;
      let x = o.x, y = o.y, h = o.heading;
      const step = 0.05, rad = o.r + s.r;
      for (let t = step; t < H; t += step) {
        const om = omega(t, x, y, h);
        h += om * step;
        x += Math.cos(h) * v * step;
        y += Math.sin(h) * v * step;
        if (Math.abs(x - s.x) > s.view + 60 || Math.abs(y - s.y) > s.view + 60) break;
        this.stamp(x, y, rad, Math.min(BINS - 1, Math.floor(t / BIN)), w, no);
      }
    }, "run");
    const calm = 1 - P.hostile;
    const vx = Math.cos(s.heading) * s.cruise, vy = Math.sin(s.heading) * s.cruise;
    for (const o of s.heads) {
      const reachable = Math.hypot(o.x - s.x, o.y - s.y) < 1.2 * (s.boost + o.boostSpeed);
      if (!reachable) continue;
      run(o, (t) => t < 0.5 ? o.omega : 0, o.speed, 0.4 * calm);
      for (const q of TURNS) run(o, (t) => t < 1 ? q * o.turnRate : 0, o.speed, 0.12 * calm);
      for (const lead of [0.5, 1.1]) {
        const tx = s.x + vx * lead, ty = s.y + vy * lead;
        run(o, (_t, x, y, h) => {
          let e = Math.atan2(ty - y, tx - x) - h;
          e = Math.atan2(Math.sin(e), Math.cos(e));
          if (Math.hypot(tx - x, ty - y) < 40) return 0;
          return Math.max(-o.turnRate, Math.min(o.turnRate, e / 0.1));
        }, o.boostSpeed, 0.5 * P.hostile);
      }
    }
    for (let b = 1; b < BINS; b++) {
      const a = b * M, p = a - M;
      for (let c = 0; c < M; c++) hazard[a + c] += hazard[p + c];
    }
  }
  risk(x, y, t) {
    const N = this.N, cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL);
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return 0;
    const b = Math.min(BINS - 1, Math.floor(t / BIN));
    return Math.min(1, this.hazard[(b * N + cy) * N + cx]);
  }
  /** Multi-source BFS: earliest time any visible opponent head can stand in a cell (bodies, ours included, block it). */
  buildArrival() {
    const { s, N, arrive, dist, ownBlock, queue } = this;
    arrive.fill(1e9);
    const lanes = s.heads.map((o) => ({ c: this.cellOf(o.x, o.y), t: 0.1, v: o.boostSpeed })).filter((l) => l.c >= 0);
    for (const l of lanes) {
      const dt = CELL * 1.13 / l.v;
      let qh = 0, qt = 0;
      if (arrive[l.c] > 0) {
        arrive[l.c] = 0;
        queue[qt++] = l.c;
      }
      while (qh < qt) {
        const c = queue[qh++], t = arrive[c] + dt;
        if (t > 3.2) continue;
        const cx = c % N;
        for (let j = 0; j < 4; j++) {
          if (j === 0 && cx === 0 || j === 1 && cx === N - 1) continue;
          const o = j === 0 ? c - 1 : j === 1 ? c + 1 : j === 2 ? c - N : c + N;
          if (o < 0 || o >= N * N || arrive[o] <= t) continue;
          if (dist[o] < 2 && t > 0.2 || ownBlock[o]) continue;
          if (qt >= queue.length) break;
          arrive[o] = t;
          queue[qt++] = o;
        }
      }
    }
  }
  cellOf(x, y) {
    const N = this.N, cx = Math.floor((x - this.ox) / CELL), cy = Math.floor((y - this.oy) / CELL);
    return cx < 0 || cy < 0 || cx >= N || cy >= N ? -1 : cy * N + cx;
  }
  buildFood() {
    const { s, params: P, FN, GN, field } = this;
    this.words = s.nFood + 31 >> 5;
    if (this.bits.length < this.cap * this.words) this.bits = new Int32Array(this.cap * (this.words + 4));
    if (this.fNext.length < s.nFood) {
      this.fNext = new Int32Array(s.fx.length);
      this.fEff = new Float64Array(s.fx.length);
    }
    this.fHead.fill(-1);
    field.fill(0);
    for (let i = 0; i < s.nFood; i++) {
      const x = s.fx[i], y = s.fy[i];
      const c = this.cellOf(x, y);
      const mine = Math.hypot(x - s.x, y - s.y) / s.cruise;
      this.fEff[i] = s.fv[i] * (c >= 0 && this.arrive[c] < mine ? P.contested : 1);
      const cx = Math.max(0, Math.min(FN - 1, Math.floor((x - this.ox) / FCELL))), cy = Math.max(0, Math.min(FN - 1, Math.floor((y - this.oy) / FCELL)));
      this.fNext[i] = this.fHead[cy * FN + cx];
      this.fHead[cy * FN + cx] = i;
      if (c >= 0 && this.dist[c] < s.r * 0.5) continue;
      const gx = Math.max(0, Math.min(GN - 1, Math.floor((x - this.ox) / GCELL))), gy = Math.max(0, Math.min(GN - 1, Math.floor((y - this.oy) / GCELL)));
      field[gy * GN + gx] += this.fEff[i];
    }
    if (P.wFar > 0) {
      this.far.set(field);
      this.blur(this.far, P.farLen);
    }
    this.blur(field, P.fieldLen);
  }
  /** Separable exponential kernel exp(−(|dx| + |dy|) / len). */
  blur(field, len) {
    const { GN } = this, a = Math.exp(-GCELL / len), tmp = new Float64Array(GN);
    for (let pass = 0; pass < 2; pass++) {
      const st = pass ? GN : 1, ln = pass ? 1 : GN;
      for (let l = 0; l < GN; l++) {
        let acc = 0;
        for (let i = 0; i < GN; i++) {
          tmp[i] = acc * a;
          acc = acc * a + field[l * ln + i * st];
        }
        acc = 0;
        for (let i = GN - 1; i >= 0; i--) {
          const v = field[l * ln + i * st];
          field[l * ln + i * st] = v + tmp[i] + acc * a;
          acc = acc * a + v;
        }
      }
    }
  }
  fieldAt(field, x, y) {
    const { GN } = this;
    const gx = Math.max(0, Math.min(GN - 1.001, (x - this.ox) / GCELL - 0.5)), gy = Math.max(0, Math.min(GN - 1.001, (y - this.oy) / GCELL - 0.5));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, c = j * GN + i;
    return (field[c] * (1 - u) + field[c + 1] * u) * (1 - v) + (field[c + GN] * (1 - u) + field[c + GN + 1] * u) * v;
  }
  // ------------------------------------------------------------------ search
  /** Expands `parent` by one segment. Returns the new node, or −1 with this.deadTime set if it collides. */
  deadTime = 0;
  extend(parent, turn, boost, dur, root) {
    const { s, params: P } = this;
    const id = this.n;
    let x = this.nx[parent], y = this.ny[parent], h = this.nh[parent], t = this.nt[parent];
    let food = this.nfood[parent], clear = this.nclear[parent], risk = this.nrisk[parent], bcost = this.nboost[parent];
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
      x += Math.cos(hm) * k;
      y += Math.sin(hm) * k;
      h += om * DT;
      t += DT;
      if (b) bcost += s.boostCost * DT;
      const ccx = Math.floor((x - this.ox) / CELL), ccy = Math.floor((y - this.oy) / CELL);
      const open = ccx >= 0 && ccy >= 0 && ccx < this.N && ccy < this.N && this.dist[ccy * this.N + ccx] > safe && s.wallDist(x, y) > safe;
      const d = open ? P.margin : this.bodyDist(x, y, t) - s.r;
      if (d <= 0.5) {
        this.deadTime = t;
        this.eatenLen = this.eatAt[id];
        return -1;
      }
      if (d < P.margin) {
        const q = 1 - d / P.margin;
        clear += q * q * DT;
      }
      const rk = this.risk(x, y, t) * this.expRisk[step0 + i + 1];
      if (rk > risk) risk = rk;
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
          if (this.eatenLen === this.eaten.length) {
            const g = new Int32Array(this.eaten.length * 2);
            g.set(this.eaten);
            this.eaten = g;
          }
          this.eaten[this.eatenLen++] = f;
          eatN++;
          food += this.fEff[f] * this.expFood[step0 + i + 1];
        }
      }
    }
    this.n++;
    this.eatN[id] = eatN;
    this.nx[id] = x;
    this.ny[id] = y;
    this.nh[id] = h;
    this.nt[id] = t;
    this.nturn[id] = turn;
    this.nb[id] = boost ? 1 : 0;
    this.nparent[id] = parent;
    this.nroot[id] = root;
    this.nfood[id] = food;
    this.nclear[id] = clear;
    this.nrisk[id] = risk;
    this.nboost[id] = bcost;
    const lx = x + Math.cos(h) * P.lead, ly = y + Math.sin(h) * P.lead;
    for (let p = id; p >= 0; p = this.nparent[p]) {
      for (let j = 0; j < this.eatN[p]; j++) {
        const f = this.eaten[this.eatAt[p] + j];
        const q = Math.abs(fx[f] - lx) + Math.abs(fy[f] - ly) >> 2;
        gone += this.fEff[f] * this.expField[q];
        if (P.wFar > 0) goneFar += this.fEff[f] * this.expFar[q];
      }
    }
    const wall = s.wallDist(x, y);
    const near = P.wField * Math.max(0, this.fieldAt(this.field, lx, ly) - gone), far = P.wFar > 0 ? P.wFar * Math.max(0, this.fieldAt(this.far, lx, ly) - goneFar) : 0;
    const field = (near + far) * this.expFood[step0 + steps] - (wall < 120 ? P.wWall * (1 - wall / 120) : 0);
    this.nfield[id] = field;
    this.nscore[id] = food + field - P.wClear * clear - P.wRisk * (200 + s.length) * risk - P.wBoost * bcost;
    return id;
  }
  /** Free territory (cells, capped) reachable from a leaf before any opponent. */
  territory(leaf, need) {
    const { s, N, dist, arrive, queue, seen } = this;
    const c0 = this.cellOf(this.nx[leaf], this.ny[leaf]);
    if (c0 < 0) return need;
    const no = ++this.seenNo, t0 = this.nt[leaf], dt = CELL * 1.13 / s.cruise;
    let qh = 0, qt = 0, level = qt, t = t0;
    queue[qt++] = c0;
    seen[c0] = no;
    level = qt;
    while (qh < qt && qt < need) {
      if (qh === level) {
        level = qt;
        t += dt;
      }
      const c = queue[qh++], cx = c % N;
      for (let j = 0; j < 4; j++) {
        if (j === 0 && cx === 0 || j === 1 && cx === N - 1) return need;
        const o = j === 0 ? c - 1 : j === 1 ? c + 1 : j === 2 ? c - N : c + N;
        if (o < 0 || o >= N * N) return need;
        if (seen[o] === no) continue;
        seen[o] = no;
        const k = this.near[o];
        if (dist[o] < s.r + 2 && !(k >= 0 && s.expiry[k] < t)) continue;
        if (arrive[o] < t) continue;
        const wx = this.ox + (o % N + 0.5) * CELL, wy = this.oy + (Math.floor(o / N) + 0.5) * CELL;
        if (s.wallDist(wx, wy) < s.r + 2) continue;
        queue[qt++] = o;
      }
    }
    return Math.min(need, qt);
  }
  // Escape manoeuvres of nearby opponents: [opponent][manoeuvre] = sampled positions until blocked by existing bodies.
  escapes = [];
  static ESC_DT = 0.1;
  buildEscapes() {
    const { s } = this;
    this.escapes = [];
    for (const o of s.heads) {
      if (Math.hypot(o.x - s.x, o.y - s.y) > 320) continue;
      const paths = [], headR = o.headR ?? o.r;
      const M = 16;
      for (const q of TURNS) {
        let x = o.x, y = o.y, h = o.heading, ok = true;
        const p = new Float64Array(M * 2);
        for (let i = 0; i < M && ok; i++) {
          const t = (i + 1) * _ApexPlanner.ESC_DT;
          if (i < 9) h += q * o.turnRate * _ApexPlanner.ESC_DT;
          x += Math.cos(h) * o.speed * _ApexPlanner.ESC_DT;
          y += Math.sin(h) * o.speed * _ApexPlanner.ESC_DT;
          p[2 * i] = x;
          p[2 * i + 1] = y;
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
  pathX = new Float64Array(64);
  pathY = new Float64Array(64);
  /** Samples the plan ending in `leaf` every ESC_DT seconds; returns the number of samples. */
  samplePlan(leaf) {
    const chain = [];
    for (let p = leaf; p > 0; p = this.nparent[p]) chain.push(p);
    const { s } = this, dt = _ApexPlanner.ESC_DT;
    let m = 0, x = this.nx[0], y = this.ny[0], h = this.nh[0], spent = this.nboost[0];
    for (; m < this.preX.length; m++) {
      this.pathX[m] = this.preX[m];
      this.pathY[m] = this.preY[m];
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const p = chain[i], om0 = this.nturn[p] * s.turnRate, steps = Math.round((this.nt[p] - this.nt[this.nparent[p]]) / dt);
      for (let j = 0; j < steps && m < 64; j++) {
        const b = this.nb[p] === 1 && spent < s.boostBudget;
        if (b) spent += s.boostCost * dt;
        const om = b ? om0 * s.boostTurn : om0, hm = h + om * dt * 0.5, k = (b ? s.boost : s.cruise) * dt;
        x += Math.cos(hm) * k;
        y += Math.sin(hm) * k;
        h += om * dt;
        this.pathX[m] = x;
        this.pathY[m++] = y;
      }
    }
    return m;
  }
  /** Expected gain (u) from opponents whose remaining escape manoeuvres this plan cuts off. */
  killValue(leaf) {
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
          for (let j = Math.min(i, m - 1); j >= 0; j--) {
            const dx = X[j] - p[2 * i], dy = Y[j] - p[2 * i + 1];
            if (dx * dx + dy * dy < lim) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) open++;
      }
      const f1 = open / TURNS.length, drop = Math.min(900, s.deathDrop * e.o.length);
      v += drop * (open === 0 ? 1 : 0.3 * (e.free - f1));
    }
    return this.params.wKill * v;
  }
  /** Head positions every ESC_DT seconds while committed commands run (index 0 = now). */
  preX = [];
  preY = [];
  /** Moves the root to where the head will be when the new action takes effect, and eats the pellets on the way. */
  commit(cmds) {
    const { s } = this, lim0 = s.r + s.eatReach, T = 1 / 30;
    let x = s.x, y = s.y, h = s.heading, t = 0, spent = 0;
    this.preX = [x];
    this.preY = [y];
    for (const c of cmds) {
      const steps = Math.max(1, Math.round(c.seconds / T)), dt = c.seconds / steps, om0 = c.turn * s.turnRate;
      for (let i = 0; i < steps; i++) {
        const b = c.boost && spent < s.boostBudget, om = b ? om0 * s.boostTurn : om0, hm = h + om * dt * 0.5, k = (b ? s.boost : s.cruise) * dt;
        if (b) spent += s.boostCost * dt;
        x += Math.cos(hm) * k;
        y += Math.sin(hm) * k;
        h += om * dt;
        t += dt;
        if (t >= this.preX.length * _ApexPlanner.ESC_DT - 1e-9) {
          this.preX.push(x);
          this.preY.push(y);
        }
        for (let f = 0; f < s.nFood; f++) {
          const dx = s.fx[f] - x, dy = s.fy[f] - y, lim = lim0 + s.fr[f], w = f >> 5, bit = 1 << (f & 31);
          if (dx * dx + dy * dy >= lim * lim || this.bits[w] & bit) continue;
          this.bits[w] |= bit;
          this.eaten[this.eatenLen++] = f;
          this.eatN[0]++;
        }
      }
    }
    this.nx[0] = x;
    this.ny[0] = y;
    this.nh[0] = h;
    this.nt[0] = t;
    this.nboost[0] = spent;
  }
  plan(scene, prevTurn = 0, committed = []) {
    this.s = scene;
    const s = scene, { budget: B, params: P } = this;
    this.alloc(s.view);
    this.ox = s.x - s.view;
    this.oy = s.y - s.view;
    this.buildObstacles();
    this.buildHazard();
    this.buildArrival();
    this.buildFood();
    this.buildEscapes();
    this.eatenLen = 0;
    this.n = 1;
    this.bits.fill(0, 0, this.words);
    this.nx[0] = s.x;
    this.ny[0] = s.y;
    this.nh[0] = s.heading;
    this.nt[0] = 0;
    this.nparent[0] = -1;
    this.eatN[0] = 0;
    this.eatAt[0] = 0;
    this.nfood[0] = this.nclear[0] = this.nrisk[0] = this.nboost[0] = 0;
    this.commit(committed);
    const cands = [];
    let beam = [];
    for (let i = 0; i < ROOT_TURNS.length; i++) for (let b = 0; b < (s.canBoost ? 2 : 1); b++) {
      const root = cands.length;
      const c = { turn: ROOT_TURNS[i], boost: b === 1, total: -Infinity, food: 0, clearance: 0, risk: 0, boostCost: 0, field: 0, space: 0, kill: 0, dead: true, pruned: false, deadTime: 0, leaf: -1 };
      cands.push(c);
      const id = this.extend(0, c.turn, c.boost, B.segments[0], root);
      if (id < 0) c.deadTime = this.deadTime;
      else beam.push(id);
    }
    let reached = false;
    const dropped = /* @__PURE__ */ new Set();
    const quota = Math.max(3, Math.ceil(B.beam / 5));
    const perRoot = new Int32Array(cands.length);
    const bins = /* @__PURE__ */ new Set();
    for (let d = 1; d < B.segments.length && beam.length; d++) {
      const kids = [];
      const last = d === B.segments.length - 1;
      for (const p of beam) {
        const root = this.nroot[p];
        for (const turn of TURNS) for (let b = 0; b < (s.canBoost ? 2 : 1); b++) {
          const id = this.extend(p, turn, b === 1, B.segments[d], root);
          if (id < 0) {
            if (this.deadTime > cands[root].deadTime) cands[root].deadTime = this.deadTime;
          } else kids.push(id);
        }
      }
      if (!kids.length) {
        for (const p of beam) cands[this.nroot[p]].deadTime = Math.max(cands[this.nroot[p]].deadTime, this.nt[p]);
        beam = [];
        break;
      }
      kids.sort((a, b) => this.nscore[b] - this.nscore[a] || a - b);
      reached = last;
      for (const c of cands) c.pruned = false;
      for (const k of kids) {
        const c = cands[this.nroot[k]];
        if (!c.pruned) {
          c.pruned = true;
          c.leaf = k;
        }
      }
      for (const c of dropped) c.pruned = true;
      perRoot.fill(0);
      bins.clear();
      beam = [];
      const width = last ? B.leaves : B.beam, q = last ? Math.max(2, Math.ceil(B.leaves / 4)) : quota;
      for (const k of kids) {
        if (beam.length >= width) break;
        const root = this.nroot[k];
        if (perRoot[root] >= q) continue;
        const key = ((Math.floor((this.nx[k] - this.ox) / 18) * 512 + Math.floor((this.ny[k] - this.oy) / 18)) * 16 + (Math.round(this.nh[k] / 0.4) % 16 + 16) % 16) * 2 + this.nb[k];
        if (bins.has(key)) continue;
        bins.add(key);
        perRoot[root]++;
        beam.push(k);
      }
      for (const k of kids) if (!perRoot[this.nroot[k]]) dropped.add(cands[this.nroot[k]]);
    }
    const need = Math.min(this.N * this.N / 3, Math.round(P.spaceNeed * (s.r / 12) ** P.spaceGrow));
    for (const leaf of beam) {
      const c = cands[this.nroot[leaf]];
      const room = this.territory(leaf, need) / need;
      const space = P.wSpace * (200 + s.length) * (1 - room) * (1 - room), kill = this.killValue(leaf);
      const total = this.nscore[leaf] - space + kill;
      if (reached && (c.dead || total > c.total)) {
        Object.assign(c, {
          dead: false,
          pruned: false,
          total,
          food: this.nfood[leaf],
          field: this.nfield[leaf],
          clearance: P.wClear * this.nclear[leaf],
          risk: P.wRisk * (200 + s.length) * this.nrisk[leaf],
          boostCost: P.wBoost * this.nboost[leaf],
          space,
          kill,
          leaf
        });
      }
    }
    for (const c of cands) {
      if (!c.pruned || !c.dead) continue;
      const l = c.leaf;
      Object.assign(c, { food: this.nfood[l], field: this.nfield[l], clearance: P.wClear * this.nclear[l], risk: P.wRisk * (200 + s.length) * this.nrisk[l], boostCost: P.wBoost * this.nboost[l], total: this.nscore[l] });
    }
    let best = 0;
    const value = /* @__PURE__ */ __name((c) => (c.dead ? -1e9 + c.deadTime * 1e6 : c.total) - 0.02 * Math.abs(c.turn - prevTurn), "value");
    for (let i = 1; i < cands.length; i++) if (value(cands[i]) > value(cands[best])) best = i;
    return { turn: cands[best].turn, boost: cands[best].boost, best, candidates: cands };
  }
  /** Predicted head position when the planned action takes effect (= the current position without latency). */
  get root() {
    return { x: this.nx[0], y: this.ny[0] };
  }
  /** Head positions along a candidate's best plan (for overlays), valid until the next plan() call. */
  pathOf(c) {
    if (c.leaf < 0) return [[this.s.x, this.s.y]];
    const m = this.samplePlan(c.leaf);
    return Array.from({ length: m }, (_, i) => [this.pathX[i], this.pathY[i]]);
  }
};

// ../src/ai/apex/scene.ts
var Scene = class {
  static {
    __name(this, "Scene");
  }
  // --- own snake
  id = 0;
  x = 0;
  y = 0;
  heading = 0;
  r = 0;
  length = 0;
  cruise = 0;
  boost = 0;
  /** Maximum turn rate (rad/s). */
  turnRate = 0;
  /** Turn rate multiplier while boosting. */
  boostTurn = 1;
  canBoost = false;
  /** Length lost per second of boost, and how much can be spent before boost cuts out. */
  boostCost = 0;
  boostBudget = 0;
  /** Extra mouth reach beyond head radius + pellet radius. */
  eatReach = 0;
  /** Fraction of an opponent's length that becomes food when it dies. */
  deathDrop = 0.6;
  view = 480;
  arena = { kind: "square", size: 3e3 };
  // --- body capsules of every snake in view (own body included, flagged by owner === id)
  nSeg = 0;
  ax = new Float64Array(1024);
  ay = new Float64Array(1024);
  bx = new Float64Array(1024);
  by = new Float64Array(1024);
  sr = new Float64Array(1024);
  owner = new Int32Array(1024);
  /** Seconds until the tail has left this capsule. */
  expiry = new Float64Array(1024);
  heads = [];
  nFood = 0;
  fx = new Float64Array(1024);
  fy = new Float64Array(1024);
  fv = new Float64Array(1024);
  fr = new Float64Array(1024);
  reset() {
    this.nSeg = 0;
    this.nFood = 0;
    this.heads.length = 0;
  }
  addSegment(owner, ax, ay, bx, by, r, expiry) {
    if (this.nSeg === this.ax.length) {
      for (const k of ["ax", "ay", "bx", "by", "sr", "expiry"]) this[k] = grow(this[k]);
      const o = new Int32Array(this.owner.length * 2);
      o.set(this.owner);
      this.owner = o;
    }
    const i = this.nSeg++;
    this.ax[i] = ax;
    this.ay[i] = ay;
    this.bx[i] = bx;
    this.by[i] = by;
    this.sr[i] = r;
    this.owner[i] = owner;
    this.expiry[i] = expiry;
  }
  addFood(x, y, value, r) {
    if (this.nFood === this.fx.length) for (const k of ["fx", "fy", "fv", "fr"]) this[k] = grow(this[k]);
    const i = this.nFood++;
    this.fx[i] = x;
    this.fy[i] = y;
    this.fv[i] = value;
    this.fr[i] = r;
  }
  /** Signed distance from a point to the arena wall (negative outside). */
  wallDist(x, y) {
    const a = this.arena;
    if (a.kind === "square") return Math.min(x, y, a.size - x, a.size - y);
    return a.r - Math.hypot(x - a.x, y - a.y);
  }
};
function grow(a) {
  const b = new Float64Array(a.length * 2);
  b.set(a);
  return b;
}
__name(grow, "grow");

// ../src/external/cobrinha.ts
var TICK = 0.05;
var WORLD = 4e3;
var CRUISE = 155;
var BOOST = 272;
var BOOST_MASS = 14;
var DRAIN = 2.1;
var PER_MASS = 3.2;
var HIT = 0.82;
var DEFAULT_VIEW = 1e3;
var COBRINHA_APEX = { ...DEFAULT_APEX, wFar: 0.1, farLen: 300 };
var lengthOf = /* @__PURE__ */ __name((mass) => 70 + mass * PER_MASS, "lengthOf");
var turnRate = /* @__PURE__ */ __name((mass) => Math.max(1.7, Math.min(3.3, 3.3 - mass * 18e-4)), "turnRate");
function sceneFromState(st, me, omega, s, view = DEFAULT_VIEW) {
  s.reset();
  s.id = 0;
  s.x = me.x;
  s.y = me.y;
  s.heading = me.angle;
  s.length = lengthOf(me.mass);
  s.r = HIT * me.radius;
  s.eatReach = (1 - HIT) * me.radius;
  s.cruise = CRUISE;
  s.boost = BOOST;
  s.turnRate = turnRate(me.mass);
  s.canBoost = me.mass > BOOST_MASS + 1;
  s.boostCost = DRAIN * PER_MASS;
  s.boostBudget = Math.max(0, me.mass - BOOST_MASS) * PER_MASS;
  s.deathDrop = 0.5;
  s.view = view;
  s.arena = { kind: "square", size: WORLD };
  st.players.forEach((o, i) => {
    const id = o.id === me.id ? 0 : i + 1, P = o.snake, r = HIT * o.radius, reach = view + r;
    let total = 0;
    for (let k = 1; k < P.length; k++) total += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    let arc = Math.max(0, lengthOf(o.mass) - total);
    for (let k = P.length - 2; k >= 0; k--) {
      const [ax, ay] = P[k + 1], [bx, by] = P[k];
      arc += Math.hypot(bx - ax, by - ay);
      if (Math.hypot(bx - me.x, by - me.y) < reach) s.addSegment(id, ax, ay, bx, by, r, arc / CRUISE);
    }
    if (id === 0 || Math.hypot(o.x - me.x, o.y - me.y) > view) return;
    s.heads.push({
      id,
      x: o.x,
      y: o.y,
      heading: o.angle,
      omega: omega(o),
      speed: o.boosting ? BOOST : CRUISE,
      boostSpeed: o.mass > BOOST_MASS ? BOOST : CRUISE,
      turnRate: turnRate(o.mass),
      r,
      length: lengthOf(o.mass)
    });
  });
  for (const [x, y, mass] of st.foods) {
    if (Math.hypot(x - me.x, y - me.y) < view) s.addFood(x, y, mass * PER_MASS, 3.2 + Math.sqrt(Math.max(0.1, mass)) * 1.5);
  }
  return s;
}
__name(sceneFromState, "sceneFromState");
var CobrinhaPilot = class {
  constructor(params = COBRINHA_APEX, view = DEFAULT_VIEW) {
    this.view = view;
    this.planner = new ApexPlanner(params);
  }
  view;
  static {
    __name(this, "CobrinhaPilot");
  }
  planner;
  scene = new Scene();
  last = /* @__PURE__ */ new Map();
  n = 0;
  turn = 0;
  boost = false;
  planMs = 0;
  plans = 0;
  command(st, id) {
    const me = st.players.find((p) => p.id === id);
    if (!me) {
      this.n = 0;
      this.turn = 0;
      return null;
    }
    const rate = turnRate(me.mass);
    if (this.n++ % 2 === 0) {
      const t0 = performance.now();
      const p = this.planner.plan(sceneFromState(st, me, (o) => {
        const a = this.last.get(o.id);
        if (a === void 0) return 0;
        const m = turnRate(o.mass);
        return Math.max(-m, Math.min(m, Math.atan2(Math.sin(o.angle - a), Math.cos(o.angle - a)) / TICK));
      }, this.scene, this.view), this.turn);
      this.turn = p.turn;
      this.boost = p.boost;
      this.planMs += performance.now() - t0;
      this.plans++;
    }
    this.last = new Map(st.players.map((p) => [p.id, p.angle]));
    return { angle: me.angle + this.turn * rate * TICK, boost: this.boost };
  }
};

// src/room.js
var CONFIG = {
  worldW: 4e3,
  worldH: 4e3,
  tickMs: 50,
  // 20 Hz
  baseSpeed: 155,
  // unidades/segundo
  boostSpeed: 272,
  boostMinMass: 14,
  boostDrainPerSec: 2.1,
  boostDropEverySec: 0.22,
  initialMass: 10,
  targetFood: 650,
  maxFood: 950,
  targetSnakes: 10,
  // humanos + bots
  botRespawnDelayMs: 2500
};
CONFIG.dt = CONFIG.tickMs / 1e3;
var SKINS = [
  { id: "classic", label: "Cl\xE1ssica", primary: "#ff5252", secondary: "#b71c1c", hue: 2 },
  { id: "mint", label: "Menta", primary: "#3ddc84", secondary: "#0f7a4d", hue: 145 },
  { id: "ocean", label: "Oceano", primary: "#448aff", secondary: "#173f8f", hue: 219 },
  { id: "sun", label: "Sol", primary: "#ffd740", secondary: "#b8860b", hue: 45 },
  { id: "grape", label: "Uva", primary: "#b388ff", secondary: "#5e35b1", hue: 262 },
  { id: "tangerine", label: "Tangerina", primary: "#ffab40", secondary: "#b25b09", hue: 33 },
  { id: "ice", label: "Gelo", primary: "#4dd0e1", secondary: "#08707e", hue: 187 },
  { id: "rose", label: "Rosa", primary: "#ff80ab", secondary: "#ad335f", hue: 340 },
  { id: "stripes", label: "Listras", primary: "#eceff1", secondary: "#263238", hue: 0 },
  { id: "rainbow", label: "Arco-\xEDris", primary: "#ff5252", secondary: "#ffd740", hue: 0 },
  { id: "espectro", label: "Espectro", primary: "#ff5252", secondary: "#ffd740", hue: 0 },
  { id: "aurora", label: "Aurora", primary: "#69f0ae", secondary: "#4dd0e1", hue: 150 },
  { id: "doce", label: "Doce", primary: "#ff80ab", secondary: "#4dd0e1", hue: 320 },
  { id: "pordosol", label: "P\xF4r do Sol", primary: "#ff7043", secondary: "#ff80ab", hue: 340 },
  { id: "mare", label: "Mar\xE9", primary: "#00e5ff", secondary: "#7c4dff", hue: 200 },
  { id: "galaxia", label: "Gal\xE1xia", primary: "#b388ff", secondary: "#ff80ab", hue: 270 }
];
var SKIN_BY_ID = {};
for (const s of SKINS) SKIN_BY_ID[s.id] = s;
var BOT_NAMES = ["Ziggy", "Noodle", "V\xEDbora", "Slinky", "Python Jr", "Lagarta", "Turbo", "Mamba", "Fiona", "Kaa", "Rango", "Sasha", "Banz\xE9", "Trov\xE3o", "Luna", "Bolt"];
var META = {
  world: { w: CONFIG.worldW, h: CONFIG.worldH },
  tickMs: CONFIG.tickMs,
  skins: SKINS.map((s) => ({ id: s.id, label: s.label, primary: s.primary, secondary: s.secondary, hue: s.hue })),
  config: {
    baseSpeed: CONFIG.baseSpeed,
    boostSpeed: CONFIG.boostSpeed,
    initialMass: CONFIG.initialMass
  }
};
var idCounter = 1;
function randInt(a, b) {
  return Math.floor(Math.random() * (b - a + 1)) + a;
}
__name(randInt, "randInt");
function randFloat(a, b) {
  return a + Math.random() * (b - a);
}
__name(randFloat, "randFloat");
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
__name(clamp, "clamp");
function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}
__name(dist2, "dist2");
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}
__name(normAngle, "normAngle");
function angleDiff(target, current) {
  return normAngle(target - current);
}
__name(angleDiff, "angleDiff");
function radiusFromMass(mass) {
  return 9 + 14 * Math.log10(1 + mass / 25);
}
__name(radiusFromMass, "radiusFromMass");
function lengthFromMass(mass) {
  return 70 + mass * 3.2;
}
__name(lengthFromMass, "lengthFromMass");
function foodRadius(mass) {
  return 3.2 + Math.sqrt(Math.max(0.1, mass)) * 1.5;
}
__name(foodRadius, "foodRadius");
function turnRateFromMass(mass) {
  return clamp(3.3 - mass * 18e-4, 1.7, 3.3);
}
__name(turnRateFromMass, "turnRateFromMass");
function sanitizeName(name) {
  const clean = String(name || "").replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 18);
  return clean || "Player";
}
__name(sanitizeName, "sanitizeName");
var Room = class {
  static {
    __name(this, "Room");
  }
  constructor(code) {
    this.code = code;
    this.clients = /* @__PURE__ */ new Set();
    this.profiles = /* @__PURE__ */ new Map();
    this.players = /* @__PURE__ */ new Map();
    this.foods = [];
    this.respawnQueue = [];
    this.tickTimer = null;
    this.lastTopUp = 0;
    this.maintainFoods(CONFIG.targetFood);
  }
  get aliveCount() {
    return this.players.size;
  }
  maintainFoods(target) {
    target = target || CONFIG.targetFood;
    let guard = 0;
    while (this.foods.length < target && guard++ < target * 2) {
      this.spawnFood();
    }
    if (this.foods.length > CONFIG.maxFood) this.foods.length = CONFIG.maxFood;
  }
  spawnFood(forceKind) {
    const x = randFloat(20, CONFIG.worldW - 20);
    const y = randFloat(20, CONFIG.worldH - 20);
    let kind = 0;
    let mass = 1;
    let hue = randInt(0, 359);
    const roll = Math.random();
    if (forceKind === 1 || !forceKind && roll > 0.97) {
      kind = 1;
      mass = 6;
      hue = 48;
    } else if (!forceKind && roll > 0.9) {
      mass = 2.5;
    }
    this.foods.push({ x, y, mass, kind, hue });
  }
  randomSpawnAngle() {
    return randFloat(-Math.PI, Math.PI);
  }
  spawnSnake(p) {
    const len = lengthFromMass(p.mass);
    const spacing = 7.5;
    const count = Math.max(6, Math.floor(len / spacing));
    for (let attempt = 0; attempt < 40; attempt++) {
      const margin = 180;
      const hx2 = randFloat(margin, CONFIG.worldW - margin);
      const hy2 = randFloat(margin, CONFIG.worldH - margin);
      let clear = true;
      for (const q of this.players.values()) {
        if (q !== p && q.points.length && dist2(hx2, hy2, q.points[0].x, q.points[0].y) < 280 * 280) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const dx = Math.cos(p.angle);
      const dy = Math.sin(p.angle);
      const pts = [];
      let ok = true;
      for (let i = 0; i < count; i++) {
        const px = hx2 - dx * spacing * i;
        const py = hy2 - dy * spacing * i;
        if (px < 8 || px > CONFIG.worldW - 8 || py < 8 || py > CONFIG.worldH - 8) {
          ok = false;
          break;
        }
        pts.push({ x: px, y: py });
      }
      if (ok) {
        p.points = pts;
        return;
      }
    }
    const hx = CONFIG.worldW / 2;
    const hy = CONFIG.worldH / 2;
    p.angle = 0;
    p.points = [];
    for (let i = 0; i < count; i++) p.points.push({ x: hx - spacing * i, y: hy });
  }
  addPlayerRecord(opts) {
    const skin = SKIN_BY_ID[opts.skin] ? opts.skin : "classic";
    const def = SKIN_BY_ID[skin];
    const p = {
      id: opts.id || "p" + idCounter++,
      name: sanitizeName(opts.name),
      skin,
      color: def.primary,
      hue: def.hue,
      angle: opts.angle !== void 0 ? opts.angle : this.randomSpawnAngle(),
      targetAngle: 0,
      mass: CONFIG.initialMass,
      radius: radiusFromMass(CONFIG.initialMass),
      points: [],
      boosting: false,
      boostDropAcc: 0,
      isBot: !!opts.isBot,
      ws: opts.ws || null,
      wander: randFloat(-0.6, 0.6),
      thinkSeed: Math.random() * 1e3
    };
    p.targetAngle = p.angle;
    this.spawnSnake(p);
    this.players.set(p.id, p);
    return p;
  }
  ensureBots() {
    const now = Date.now();
    if (now - this.lastTopUp < 1e3) return;
    this.lastTopUp = now;
    while (this.players.size < CONFIG.targetSnakes) {
      const used = /* @__PURE__ */ new Set();
      for (const p of this.players.values()) used.add(p.name);
      for (const r of this.respawnQueue) used.add(r.name);
      let name = BOT_NAMES[randInt(0, BOT_NAMES.length - 1)];
      let suffix = 2;
      while (used.has(name)) {
        name = BOT_NAMES[randInt(0, BOT_NAMES.length - 1)] + " " + suffix++;
        if (suffix > 40) break;
      }
      const skin = SKINS[randInt(0, SKINS.length - 1)].id;
      this.addPlayerRecord({ name, skin, isBot: true });
    }
  }
  start() {
    if (this.tickTimer) return;
    this.ensureBots();
    this.tickTimer = setInterval(() => this.tick(), CONFIG.tickMs);
  }
  stop() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }
  // ---- inputs ----
  onAngle(ws, angle) {
    if (typeof angle !== "number" || !isFinite(angle)) return;
    const prof = this.profiles.get(ws);
    if (!prof) return;
    const now = Date.now();
    if (now - (prof.lastInputAt || 0) < 20) return;
    prof.lastInputAt = now;
    const p = this.players.get(prof.id);
    if (!p) return;
    p.targetAngle = normAngle(angle);
  }
  onDir(ws, dir) {
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    if (typeof dir !== "number" || dir < 0 || dir > 3) return;
    this.onAngle(ws, angles[dir | 0]);
  }
  onBoost(ws, on) {
    const prof = this.profiles.get(ws);
    if (!prof) return;
    const p = this.players.get(prof.id);
    if (!p) return;
    if (on === void 0 || on === null) {
      p.boostUntil = Date.now() + 1e3;
      p.boosting = true;
    } else {
      p.boosting = !!on;
      if (p.boosting) p.boostUntil = 0;
    }
  }
  onRespawn(ws) {
    const prof = this.profiles.get(ws);
    if (!prof) return;
    if (this.players.has(prof.id)) return;
    const p = this.addPlayerRecord({ id: prof.id, name: prof.name, skin: prof.skin, ws });
    prof.id = p.id;
    const s = this.snapshot();
    ws.send(JSON.stringify({
      type: "welcome",
      room: this.code,
      id: p.id,
      you: s.players.find((q) => q.id === p.id),
      players: s.players,
      foods: s.foods,
      leaderboard: s.leaderboard,
      meta: META
    }));
    this.broadcast();
  }
  // ---- movimento ----
  trimPoints(p) {
    const target = lengthFromMass(p.mass);
    const pts = p.points;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const seg = Math.sqrt(dx * dx + dy * dy);
      if (seg <= 0) continue;
      acc += seg;
      if (acc >= target) {
        const remaining = target - (acc - seg);
        const t = remaining / seg;
        const tail = { x: pts[i - 1].x + dx * t, y: pts[i - 1].y + dy * t };
        p.points = pts.slice(0, i);
        p.points.push(tail);
        return;
      }
    }
  }
  movePlayer(p) {
    const dt = CONFIG.dt;
    if (p.isBot) this.botThink(p);
    let diff = angleDiff(p.targetAngle, p.angle);
    const maxTurn = turnRateFromMass(p.mass) * dt;
    if (Math.abs(diff) <= maxTurn) p.angle = p.targetAngle;
    else p.angle = normAngle(p.angle + Math.sign(diff) * maxTurn);
    const wantBoost = p.boosting || p.boostUntil && Date.now() < p.boostUntil;
    const effBoost = wantBoost && p.mass > CONFIG.boostMinMass;
    p.effBoosting = effBoost;
    if (effBoost) {
      p.mass = Math.max(CONFIG.initialMass, p.mass - CONFIG.boostDrainPerSec * dt);
      p.boostDropAcc += dt;
      if (p.boostDropAcc >= CONFIG.boostDropEverySec) {
        p.boostDropAcc = 0;
        const tail = p.points[p.points.length - 1];
        if (tail) this.foods.push({ x: tail.x + randFloat(-6, 6), y: tail.y + randFloat(-6, 6), mass: 1.1, kind: 2, hue: p.hue });
      }
    }
    const speed = effBoost ? CONFIG.boostSpeed : CONFIG.baseSpeed;
    const head = p.points[0];
    const nx = head.x + Math.cos(p.angle) * speed * dt;
    const ny = head.y + Math.sin(p.angle) * speed * dt;
    p.points.unshift({ x: nx, y: ny });
    p.radius = radiusFromMass(p.mass);
    this.trimPoints(p);
  }
  botThink(p) {
    const head = p.points[0];
    if (!head) return;
    const sense = 300 + p.radius * 5;
    let best = null;
    let bestD = Infinity;
    for (const f of this.foods) {
      const d2 = dist2(head.x, head.y, f.x, f.y);
      if (d2 < bestD) {
        bestD = d2;
        best = f;
      }
    }
    let target = null;
    if (best && bestD < sense * sense) target = Math.atan2(best.y - head.y, best.x - head.x);
    const wallMargin = 260;
    const nearWall = head.x < wallMargin || head.x > CONFIG.worldW - wallMargin || head.y < wallMargin || head.y > CONFIG.worldH - wallMargin;
    if (nearWall) {
      target = Math.atan2(CONFIG.worldH / 2 - head.y, CONFIG.worldW / 2 - head.x);
    }
    if (!nearWall && p.mass > 120) {
      let prey = null;
      let preyD2 = Infinity;
      for (const q of this.players.values()) {
        if (q === p || !q.points.length || q.mass * 2 > p.mass) continue;
        const d2 = dist2(head.x, head.y, q.points[0].x, q.points[0].y);
        if (d2 < preyD2) {
          preyD2 = d2;
          prey = q;
        }
      }
      if (prey && preyD2 < 340 * 340) {
        const ph = prey.points[0];
        const orbitR = p.radius + prey.radius + 90;
        if (lengthFromMass(p.mass) > 2 * Math.PI * orbitR * 0.72) {
          const phi = Math.atan2(head.y - ph.y, head.x - ph.x);
          const cross = Math.cos(p.angle) * Math.sin(phi) - Math.sin(p.angle) * Math.cos(phi);
          const sign = cross <= 0 ? 1 : -1;
          const px = ph.x + Math.cos(prey.angle) * 40;
          const py = ph.y + Math.sin(prey.angle) * 40;
          const oa = phi + sign * 0.9;
          const desx = clamp(px + Math.cos(oa) * orbitR, 60, CONFIG.worldW - 60);
          const desy = clamp(py + Math.sin(oa) * orbitR, 60, CONFIG.worldH - 60);
          p.targetAngle = normAngle(Math.atan2(desy - head.y, desx - head.x));
          p.boosting = preyD2 > (orbitR + 90) * (orbitR + 90);
          return;
        }
      }
    }
    const look = p.radius * 7 + 70;
    const lx = head.x + Math.cos(p.angle) * look;
    const ly = head.y + Math.sin(p.angle) * look;
    let avoid = null;
    for (const q of this.players.values()) {
      if (q === p || !q.points.length) continue;
      const rr = p.radius + q.radius + 40;
      for (let i = 0; i < q.points.length; i += 2) {
        const pt = q.points[i];
        if (dist2(lx, ly, pt.x, pt.y) < rr * rr) {
          avoid = Math.atan2(head.y - pt.y, head.x - pt.x);
          break;
        }
      }
      if (avoid !== null) break;
    }
    p.wander += (Math.random() - 0.5) * 0.12;
    p.wander = clamp(p.wander, -0.7, 0.7);
    if (avoid !== null) target = avoid;
    if (target === null) target = p.angle + p.wander * 0.4;
    p.targetAngle = normAngle(target);
    p.boosting = !!(best && bestD > 200 * 200 && p.mass > 45 && avoid === null && Math.random() < 0.02);
  }
  eatFor(p) {
    const head = p.points[0];
    const rr = p.radius;
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      const fr = foodRadius(f.mass);
      const reach = rr + fr;
      if (dist2(head.x, head.y, f.x, f.y) < reach * reach) {
        p.mass += f.mass;
        p.radius = radiusFromMass(p.mass);
        this.foods.splice(i, 1);
      }
    }
  }
  dropDeathFoods(p) {
    if (!p.points.length) return;
    const pts = p.points;
    const step = Math.max(1, Math.floor(pts.length / 90));
    const totalMass = Math.max(0, p.mass - CONFIG.initialMass) * 0.55 + 2;
    let count = 0;
    for (let i = 0; i < pts.length; i += step) count++;
    const per = count ? clamp(totalMass / count, 0.8, 6) : 1;
    for (let i = 0; i < pts.length; i += step) {
      const pt = pts[i];
      this.foods.push({ x: pt.x + randFloat(-8, 8), y: pt.y + randFloat(-8, 8), mass: per, kind: 2, hue: p.hue });
    }
  }
  killPlayer(p, cause, killer) {
    this.dropDeathFoods(p);
    this.players.delete(p.id);
    if (p.isBot) {
      this.respawnQueue.push({ at: Date.now() + CONFIG.botRespawnDelayMs, name: p.name, skin: p.skin });
    } else if (p.ws && p.ws.readyState === 1) {
      p.ws.send(JSON.stringify({
        type: "died",
        cause,
        killer: killer ? killer.name : null,
        score: Math.floor(p.mass),
        mass: Math.round(p.mass)
      }));
    }
  }
  detectDeaths() {
    const deaths = /* @__PURE__ */ new Map();
    const list = Array.from(this.players.values());
    for (const p of list) {
      const h = p.points[0];
      const m = p.radius * 0.55;
      if (h.x < m || h.x > CONFIG.worldW - m || h.y < m || h.y > CONFIG.worldH - m) {
        deaths.set(p.id, { cause: "wall", killer: null });
      }
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ha = a.points[0];
        const hb = b.points[0];
        const rr = (a.radius + b.radius) * 0.72;
        if (dist2(ha.x, ha.y, hb.x, hb.y) < rr * rr) {
          if (a.radius < b.radius * 0.98 && !deaths.has(a.id)) deaths.set(a.id, { cause: "headon", killer: b });
          else if (b.radius < a.radius * 0.98 && !deaths.has(b.id)) deaths.set(b.id, { cause: "headon", killer: a });
          else {
            if (!deaths.has(a.id)) deaths.set(a.id, { cause: "headon", killer: b });
            if (!deaths.has(b.id)) deaths.set(b.id, { cause: "headon", killer: a });
          }
        }
      }
    }
    for (const p of list) {
      if (deaths.has(p.id)) continue;
      const head = p.points[0];
      for (const q of list) {
        if (q === p || deaths.has(q.id)) continue;
        const rr = (p.radius + q.radius) * 0.82;
        const rr2 = rr * rr;
        let found = false;
        for (let i = 1; i < q.points.length; i++) {
          const pt = q.points[i];
          const dx = pt.x - head.x;
          if (dx > rr || dx < -rr) continue;
          const dy = pt.y - head.y;
          if (dy > rr || dy < -rr) continue;
          if (dx * dx + dy * dy < rr2) {
            found = true;
            break;
          }
        }
        if (found) {
          deaths.set(p.id, { cause: "snake", killer: q });
          break;
        }
      }
    }
    return deaths;
  }
  tick() {
    const now = Date.now();
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      if (now >= this.respawnQueue[i].at) {
        const r = this.respawnQueue.splice(i, 1)[0];
        this.addPlayerRecord({ name: r.name, skin: r.skin, isBot: true });
      }
    }
    this.ensureBots();
    this.maintainFoods(CONFIG.targetFood);
    const list = Array.from(this.players.values());
    for (const p of list) this.movePlayer(p);
    for (const p of list) if (this.players.has(p.id)) this.eatFor(p);
    const deaths = this.detectDeaths();
    for (const [id, info] of deaths) {
      const p = this.players.get(id);
      if (p) this.killPlayer(p, info.cause, info.killer);
    }
    this.broadcast();
  }
  // ---- rede / snapshot ----
  round1(v) {
    return Math.round(v * 10) / 10;
  }
  snapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        skin: p.skin,
        color: p.color,
        hue: p.hue,
        angle: Math.round(normAngle(p.angle) * 1e3) / 1e3,
        x: this.round1(p.points[0] ? p.points[0].x : 0),
        y: this.round1(p.points[0] ? p.points[0].y : 0),
        radius: Math.round(p.radius * 10) / 10,
        mass: Math.round(p.mass),
        score: Math.floor(p.mass),
        boosting: !!p.effBoosting,
        isBot: !!p.isBot,
        snake: p.points.map((s) => [this.round1(s.x), this.round1(s.y)])
      });
    }
    const foods = this.foods.map((f) => [this.round1(f.x), this.round1(f.y), Math.round(f.mass * 10) / 10, f.kind, f.hue]);
    const leaderboard = Array.from(this.players.values()).sort((a, b) => b.mass - a.mass).slice(0, 10).map((p) => ({ id: p.id, name: p.name, score: Math.floor(p.mass) }));
    return { players, foods, leaderboard, playerCount: this.players.size };
  }
  stateMessage() {
    const s = this.snapshot();
    return { type: "state", room: this.code, players: s.players, foods: s.foods, leaderboard: s.leaderboard, playerCount: s.playerCount };
  }
  broadcast() {
    if (!this.clients.size) return;
    const data = JSON.stringify(this.stateMessage());
    for (const ws of this.clients) if (ws.readyState === 1) ws.send(data);
  }
  removeClient(ws) {
    this.clients.delete(ws);
    const prof = this.profiles.get(ws);
    if (prof) {
      const p = this.players.get(prof.id);
      if (p) this.players.delete(p.id);
      this.profiles.delete(ws);
    }
    if (this.clients.size === 0) {
      this.stop();
    }
  }
};

// src/arena.ts
var NO_STATS = { humanLives: 0, humanKilledByApex: 0, apexKilledByHuman: 0, apexDeaths: 0, apexLives: 0, bestHuman: 0, bestApex: 0, humanSeconds: 0, apexSeconds: 0 };
var MAX_PLAYERS = 20;
var MAX_WATCHERS = 20;
var APEX_ID = "apex";
var RESPAWN_TICKS = 60;
var Arena = class {
  constructor(stats) {
    this.stats = stats;
    this.pilot = new CobrinhaPilot();
    const kill = this.room.killPlayer.bind(this.room);
    this.room.killPlayer = (p, cause, killer) => {
      this.record(p, killer);
      kill(p, cause, killer);
    };
    const add = this.room.addPlayerRecord.bind(this.room);
    this.room.addPlayerRecord = (o) => {
      const p = add(o.isBot ? { ...o, name: `\uBD07 ${String(o.name).replace(/^봇 /, "")}` } : o);
      if (!p.isBot) this.born.set(p.id, this.tick);
      return p;
    };
    this.room.broadcast = () => {
    };
    this.room.stop = () => {
    };
  }
  stats;
  static {
    __name(this, "Arena");
  }
  room = new Room("main");
  watchers = /* @__PURE__ */ new Set();
  pilot;
  foodIds = /* @__PURE__ */ new Map();
  nextFood = 1;
  apexBack = 0;
  born = /* @__PURE__ */ new Map();
  tick = 0;
  get humans() {
    return this.room.profiles.size;
  }
  get empty() {
    return this.humans + this.watchers.size === 0;
  }
  record(p, killer) {
    const s = this.stats, life = (this.tick - (this.born.get(p.id) ?? this.tick)) * CONFIG.dt, human = /* @__PURE__ */ __name((q) => q && !q.isBot && q.id !== APEX_ID, "human");
    if (p.id === APEX_ID) {
      s.apexDeaths++;
      s.apexSeconds += life;
      s.bestApex = Math.max(s.bestApex, Math.round(p.mass));
      if (human(killer)) s.apexKilledByHuman++;
    } else if (human(p)) {
      s.humanLives++;
      s.humanSeconds += life;
      s.bestHuman = Math.max(s.bestHuman, Math.round(p.mass));
      if (killer?.id === APEX_ID) s.humanKilledByApex++;
    }
    this.born.delete(p.id);
  }
  /** Returns the message handler of the connection, or null when the arena is full. */
  join(ws, name, skin, watch) {
    if (watch ? this.watchers.size >= MAX_WATCHERS : this.humans >= MAX_PLAYERS) return null;
    this.spawnApex();
    if (watch) {
      this.watchers.add(ws);
      this.welcome(ws, APEX_ID);
      return () => {
      };
    }
    const p = this.room.addPlayerRecord({ name: name.replace(/🤖/gu, ""), skin, ws });
    this.room.profiles.set(ws, { id: p.id, name: p.name, skin: p.skin, lastInputAt: 0 });
    this.room.clients.add(ws);
    this.welcome(ws, p.id);
    let allowance = 60, seen = this.tick;
    return (raw) => {
      allowance = Math.min(60, allowance + (this.tick - seen) * 3);
      seen = this.tick;
      if (raw.length > 200 || allowance < 1) return;
      allowance--;
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m?.type === "angle") this.room.onAngle(ws, m.angle);
      else if (m?.type === "boost") this.room.onBoost(ws, m.on === true);
      else if (m?.type === "respawn") {
        const q = this.room.profiles.get(ws);
        if (!q || this.room.players.has(q.id)) return;
        this.room.addPlayerRecord({ id: q.id, name: q.name, skin: q.skin, ws });
        this.welcome(ws, q.id);
      }
    };
  }
  leave(ws) {
    this.watchers.delete(ws);
    this.room.removeClient(ws);
  }
  spawnApex() {
    if (this.room.players.has(APEX_ID)) return;
    this.room.addPlayerRecord({ id: APEX_ID, name: "\u{1F916} Apex", skin: "galaxia" });
    this.stats.apexLives++;
  }
  foodRow(f) {
    let id = this.foodIds.get(f);
    if (id === void 0) this.foodIds.set(f, id = this.nextFood++);
    return [Math.round(f.x), Math.round(f.y), Math.round(f.mass * 10) / 10, f.kind, f.hue, id];
  }
  welcome(ws, id) {
    const s = this.room.snapshot();
    const foods = this.room.foods.filter((f) => this.foodIds.has(f)).map((f) => this.foodRow(f));
    ws.send(JSON.stringify({ type: "welcome", room: "main", id, you: s.players.find((p) => p.id === id), players: s.players, foods, leaderboard: s.leaderboard, meta: META }));
  }
  /** One server tick (50 ms). */
  step() {
    this.tick++;
    if (!this.room.players.has(APEX_ID) && ++this.apexBack >= RESPAWN_TICKS) {
      this.apexBack = 0;
      this.spawnApex();
    }
    this.room.tick();
    const s = this.room.snapshot(), c = this.pilot.command(s, APEX_ID), me = this.room.players.get(APEX_ID);
    if (c && me) {
      me.targetAngle = c.angle;
      me.boosting = c.boost;
    }
    const live = new Set(this.room.foods), gone = [], fresh = [];
    for (const [f, id] of this.foodIds) if (!live.has(f)) {
      gone.push(id);
      this.foodIds.delete(f);
    }
    for (const f of this.room.foods) if (!this.foodIds.has(f)) fresh.push(this.foodRow(f));
    const data = JSON.stringify({ type: "state", room: "main", players: s.players, foods: fresh, gone, leaderboard: s.leaderboard, playerCount: s.playerCount });
    for (const set of [this.room.clients, this.watchers]) for (const ws of set) if (ws.readyState === 1) {
      try {
        ws.send(data);
      } catch {
      }
    }
  }
};

// src/worker.ts
var ArenaRoom = class extends DurableObject {
  static {
    __name(this, "ArenaRoom");
  }
  arena = null;
  stats = { ...NO_STATS };
  timer = null;
  constructor(ctx, env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.stats = { ...NO_STATS, ...await ctx.storage.get("stats") };
    });
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/api/stats") return Response.json({ ...this.stats, humansNow: this.arena?.humans ?? 0 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    this.arena ??= new Arena(this.stats);
    const arena = this.arena, q = url.searchParams;
    const onMessage = arena.join(server, q.get("name") ?? "", q.get("skin") ?? "", q.has("watch"));
    if (!onMessage) {
      server.send(JSON.stringify({ type: "error", message: "\uC790\uB9AC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4. \uC7A0\uC2DC \uB4A4\uC5D0 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694." }));
      server.close(1013, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    const leave = /* @__PURE__ */ __name(() => {
      arena.leave(server);
      if (arena.empty) this.pause();
    }, "leave");
    server.addEventListener("message", (e) => {
      if (typeof e.data === "string") onMessage(e.data);
    });
    server.addEventListener("close", leave);
    server.addEventListener("error", leave);
    this.timer ??= setInterval(() => {
      arena.step();
      if (arena.tick % 1200 === 0) void this.ctx.storage.put("stats", this.stats);
    }, 50);
    return new Response(null, { status: 101, webSocket: client });
  }
  pause() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.arena = null;
    void this.ctx.storage.put("stats", this.stats);
  }
};
var worker_default = {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname !== "/ws" && pathname !== "/api/stats") return env.ASSETS.fetch(req);
    const origin = req.headers.get("Origin");
    if (origin && new URL(origin).host !== new URL(req.url).host) return new Response("forbidden", { status: 403 });
    return env.ARENA.get(env.ARENA.idFromName("main")).fetch(req);
  }
};

// ../../../../tmp/claude-0/s/137382280600/scratchpad/wr/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../tmp/claude-0/s/137382280600/scratchpad/wr/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-1Tkfh1/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../../tmp/claude-0/s/137382280600/scratchpad/wr/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-1Tkfh1/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  ArenaRoom,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
