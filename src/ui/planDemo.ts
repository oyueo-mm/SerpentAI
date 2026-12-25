/**
 * Tiny version of the Apex search for the home page: every combination of five turns over four stretches (2.4 s), with
 * the game's real speed and turning circle, checked against the bodies in the picture.
 */
export type Point = [number, number];
const SCALE = 1.7, SPEED = 150 * SCALE, TURN = 3.2, TURNS = [-1, -0.5, 0, 0.5, 1], SEGMENTS = 4, STEPS = 6, DT = 0.1;
const START: Point = [190, 300], REACH = 22 + 24;
const curve = (f: (u: number) => Point, n = 40): Point[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
/** Tail to head. */
export const BODIES: Point[][] = [
  curve((u) => [470 + 70 * Math.sin(u * 4.4), -30 + 285 * u]),
  curve((u) => [1030 - 420 * u, 440 + 52 * Math.sin(u * 7)]),
];
const FACING = BODIES.map((b) => { const [p, q] = b.slice(-2); return (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI; });

export const wormPath = (p: Point[]) => 'M' + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
const blocked = (x: number, y: number) => x < 22 || y < 22 || x > 978 || y > 538 || BODIES.some((b) => b.some(([bx, by]) => (bx - x) ** 2 + (by - y) ** 2 < REACH * REACH));

interface Leaf { path: Point[]; dead: boolean }
/** The tree does not depend on the food, so it is grown once. */
function grow() {
  const leaves: Leaf[] = [], safe: string[] = [], dead: string[] = [];
  const visit = (p: Point, h: number, path: Point[], depth: number) => {
    if (depth === SEGMENTS) { leaves.push({ path, dead: false }); return; }
    for (const q of TURNS) {
      let [x, y] = p, a = h, hit = false;
      const seg: Point[] = [p];
      for (let i = 0; i < STEPS && !hit; i++) { a += q * TURN * DT; x += Math.cos(a) * SPEED * DT; y += Math.sin(a) * SPEED * DT; seg.push([x, y]); hit = blocked(x, y); }
      (hit ? dead : safe).push(wormPath(seg));
      const next = [...path, ...seg.slice(1)];
      if (hit) for (let i = 0; i < TURNS.length ** (SEGMENTS - depth - 1); i++) leaves.push({ path: next, dead: true });
      else visit([x, y], a, next, depth + 1);
    }
  };
  visit(START, 0, [START], 0);
  return { leaves, safePath: safe.join(''), deadPath: dead.join('') };
}
let tree: ReturnType<typeof grow> | null = null;

export function planFan(food: Point) {
  tree ??= grow();
  let best = tree.leaves[0], score = Infinity;
  for (const l of tree.leaves) {
    if (l.dead) continue;
    // Closest approach to the food, a little earlier being better.
    const s = Math.min(...l.path.map(([x, y], i) => Math.hypot(x - food[0], y - food[1]) + i * 2));
    if (s < score) { score = s; best = l; }
  }
  return { ...tree, bodies: BODIES, facing: FACING, best: best.path, total: tree.leaves.length, dead: tree.leaves.filter((l) => l.dead).length };
}
