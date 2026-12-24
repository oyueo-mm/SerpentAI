import type { World, Snake } from '../sim/world';
import { SPEED_UNIT, type GamePage, type PageSnake } from './slither';

/** Presents a `slither-like` World through the page interface of the adapter (tests and closed-loop evaluation). */
export function mockPage(world: World, selfId: number): GamePage {
  const R = world.rules;
  const view = (s: Snake): PageSnake => {
    const pts = [];
    // The real client keeps one point every ~42 u.
    for (let i = 0; i < s.body.vertexCount; i += 5) pts.push({ xx: s.body.vx(i), yy: s.body.vy(i) });
    return { id: s.id + 1, xx: s.x, yy: s.y, ang: s.heading, wang: s.heading + s.omega * 0.15, sp: s.speed / SPEED_UNIT, sc: s.radius(R) / 14.5, pts };
  };
  const me = world.snakes[selfId];
  const foods: GamePage['foods'] = [];
  world.queryFood(me.x - 900, me.y - 900, me.x + 900, me.y + 900, (p) => foods.push({ xx: p.x, yy: p.y, sz: 5 * Math.sqrt(p.value / 4) }));
  return { slither: me.alive ? view(me) : null, slithers: world.snakes.filter((s) => s.alive).map(view), foods, grd: R.worldSize / 2, flux_grd: R.worldSize / 2 };
}
