/**
 * Engine-independent snapshot of what one snake can see: the only input of the Apex planner. It is built from
 * the simulator by fromWorld.ts.
 * Buffers are reused between decisions; only the first `n…` entries are valid.
 */
export interface SceneHead {
  id: number;
  x: number; y: number; heading: number;
  /** Current turn rate (rad/s, + = clockwise on screen). */
  omega: number;
  speed: number; boostSpeed: number; turnRate: number;
  /** Half-width of the body this head leaves behind. */
  r: number;
  length: number;
  /** Games whose head and body differ in size: head radius, and head-to-our-centreline distance at which it dies (default r, r + own r). */
  headR?: number; hitR?: number;
}

export type Arena = { kind: 'square'; size: number } | { kind: 'circle'; x: number; y: number; r: number };

export class Scene {
  // --- own snake
  id = 0;
  x = 0; y = 0; heading = 0; r = 0; length = 0;
  cruise = 0; boost = 0;
  /** Maximum turn rate (rad/s). */
  turnRate = 0;
  /** Turn rate multiplier while boosting. */
  boostTurn = 1;
  canBoost = false;
  /** Length lost per second of boost, and how much can be spent before boost cuts out. */
  boostCost = 0; boostBudget = 0;
  /** Extra mouth reach beyond head radius + pellet radius. */
  eatReach = 0;
  /** Fraction of an opponent's length that becomes food when it dies. */
  deathDrop = 0.6;
  view = 480;
  arena: Arena = { kind: 'square', size: 3000 };

  // --- body capsules of every snake in view (own body included, flagged by owner === id)
  nSeg = 0;
  ax = new Float64Array(1024); ay = new Float64Array(1024); bx = new Float64Array(1024); by = new Float64Array(1024);
  sr = new Float64Array(1024);
  owner = new Int32Array(1024);
  /** Seconds until the tail has left this capsule. */
  expiry = new Float64Array(1024);

  heads: SceneHead[] = [];

  nFood = 0;
  fx = new Float64Array(1024); fy = new Float64Array(1024); fv = new Float64Array(1024); fr = new Float64Array(1024);

  reset(): void {
    this.nSeg = 0; this.nFood = 0; this.heads.length = 0;
  }

  addSegment(owner: number, ax: number, ay: number, bx: number, by: number, r: number, expiry: number): void {
    if (this.nSeg === this.ax.length) {
      for (const k of ['ax', 'ay', 'bx', 'by', 'sr', 'expiry'] as const) this[k] = grow(this[k]);
      const o = new Int32Array(this.owner.length * 2); o.set(this.owner); this.owner = o;
    }
    const i = this.nSeg++;
    this.ax[i] = ax; this.ay[i] = ay; this.bx[i] = bx; this.by[i] = by; this.sr[i] = r; this.owner[i] = owner; this.expiry[i] = expiry;
  }

  addFood(x: number, y: number, value: number, r: number): void {
    if (this.nFood === this.fx.length) for (const k of ['fx', 'fy', 'fv', 'fr'] as const) this[k] = grow(this[k]);
    const i = this.nFood++;
    this.fx[i] = x; this.fy[i] = y; this.fv[i] = value; this.fr[i] = r;
  }

  /** Signed distance from a point to the arena wall (negative outside). */
  wallDist(x: number, y: number): number {
    const a = this.arena;
    if (a.kind === 'square') return Math.min(x, y, a.size - x, a.size - y);
    return a.r - Math.hypot(x - a.x, y - a.y);
  }
}

function grow(a: Float64Array): Float64Array<ArrayBuffer> {
  const b = new Float64Array(a.length * 2);
  b.set(a);
  return b;
}
