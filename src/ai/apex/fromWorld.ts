import { radiusFor, speedFor, turnRateFor } from '../../sim/config';
import type { Snake, World } from '../../sim/world';
import type { Scene } from './scene';

/** Fills `s` with what `self` can see within `view` u of its head (same perception limit as the MPC baseline). */
export function sceneFromWorld(world: World, self: Snake, view: number, s: Scene): Scene {
  const R = world.rules;
  s.reset();
  s.id = self.id;
  s.x = self.x; s.y = self.y; s.heading = self.heading; s.length = self.length;
  s.r = radiusFor(R, self.length);
  s.cruise = speedFor(R, self.length, false); s.boost = speedFor(R, self.length, true);
  s.turnRate = turnRateFor(R, self.length);
  s.canBoost = self.length > R.boostMinLength;
  s.boostCost = R.boostCost; s.boostBudget = Math.max(0, self.length - R.boostMinLength);
  s.eatReach = R.eatReach; s.deathDrop = R.deathDropFraction;
  s.view = view;
  s.arena = { kind: 'square', size: R.worldSize };
  const STRIDE = 2;
  for (const o of world.snakes) {
    if (!o.alive) continue;
    const r = radiusFor(R, o.length), b = o.body, n = b.vertexCount;
    const reach = view + r, reach2 = reach * reach;
    const cruise = speedFor(R, o.length, false);
    // Growth that is not filled in yet: the tail stands still until the body has reached its new length.
    const pending = Math.max(0, o.length - b.totalLength(o.x, o.y));
    // Walk tail → head merging STRIDE engine segments (6 u each) into one capsule.
    let px = b.vx(0), py = b.vy(0), arc = 0;
    for (let i = STRIDE; ; i += STRIDE) {
      const last = i >= n;
      const x = last ? o.x : b.vx(i), y = last ? o.y : b.vy(i);
      const dx = x - self.x, dy = y - self.y;
      arc += Math.hypot(x - px, y - py);
      if (dx * dx + dy * dy < reach2) s.addSegment(o.id, px, py, x, y, r, (pending + arc) / cruise);
      px = x; py = y;
      if (last) break;
    }
    if (o.id === self.id || Math.hypot(o.x - self.x, o.y - self.y) > view) continue;
    s.heads.push({ id: o.id, x: o.x, y: o.y, heading: o.heading, omega: o.omega, speed: o.speed, boostSpeed: o.length > R.boostMinLength ? speedFor(R, o.length, true) : cruise,
      turnRate: turnRateFor(R, o.length), r, length: o.length });
  }
  world.queryFood(self.x - view, self.y - view, self.x + view, self.y + view, (p) => {
    const dx = p.x - self.x, dy = p.y - self.y;
    if (dx * dx + dy * dy <= view * view) s.addFood(p.x, p.y, p.value, p.r);
  });
  return s;
}
