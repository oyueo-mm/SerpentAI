import { describe, expect, it } from 'vitest';
import { Match } from '../../sim/match';
import { World } from '../../sim/world';
import { decodeAction } from '../../policy/action';
import { sceneFromWorld } from './fromWorld';
import { ApexPlanner } from './planner';
import { Scene } from './scene';

const planFor = (w: World) => { const p = new ApexPlanner(); return { p, plan: p.plan(sceneFromWorld(w, w.snakes[0], 480, new Scene())) }; };
const empty = () => new World({ foodTarget: 0 }, 1, { fillFood: false });

describe('Apex planner', () => {
  it('turns towards a pellet cluster and away from the wall', () => {
    const w = empty();
    w.addSnake({ x: 1500, y: 1500, heading: 0 });
    for (let i = 0; i < 10; i++) w.addPellet(1500, 1700 + 10 * i, 6, 'natural', -1);
    expect(planFor(w).plan.turn).toBeGreaterThan(0);
    const v = empty();
    v.addSnake({ x: 2900, y: 1500, heading: 0 });
    expect(Math.abs(planFor(v).plan.turn)).toBeGreaterThan(0.4);
  });

  it('measures distances to foreign bodies exactly and ignores its own body', () => {
    const w = empty();
    w.addSnake({ x: 1500, y: 1500, heading: 0 });
    w.addSnake({ x: 1700, y: 1600, heading: -Math.PI / 2, length: 600 }); // body: vertical line x = 1700, y 1600 … 2200
    const { p } = planFor(w), r = w.snakes[1].radius(w.rules);
    for (const [x, y] of [[1600, 1700], [1680, 1800], [1750, 1650]]) expect(p.bodyDist(x, y, 0)).toBeCloseTo(Math.abs(x - 1700) - r, 1);
    expect(p.bodyDist(1450, 1500, 0)).toBeGreaterThan(200 - r); // on top of the own body
  });

  it('knows that a tail moves away', () => {
    const w = empty();
    w.addSnake({ x: 1500, y: 1500, heading: 0 });
    w.addSnake({ x: 1700, y: 1500, heading: -Math.PI / 2, length: 240 }); // tail end at y = 1740
    const { p } = planFor(w);
    expect(p.bodyDist(1700, 1720, 0)).toBeLessThan(0);
    expect(p.bodyDist(1700, 1720, 1)).toBeGreaterThan(50);
  });

  it('avoids a body that a straight course would hit', () => {
    const w = empty();
    w.addSnake({ x: 1500, y: 1500, heading: 0 });
    w.addSnake({ x: 1660, y: 1250, heading: -Math.PI / 2, length: 700 });
    const p = new ApexPlanner(), scene = new Scene();
    for (let t = 0; t < 40; t++) {
      const c = p.plan(sceneFromWorld(w, w.snakes[0], 480, scene));
      for (let k = 0; k < 3; k++) w.step([{ turn: c.turn, boost: c.boost }]);
    }
    expect(w.snakes[0].alive).toBe(true);
  });

  it('is deterministic through save and restore', () => {
    const cfg = { seed: 3, agents: ['apex', 'mpc', 'hybrid', 'apex', 'greedy'].map((policy) => ({ policy })), respawn: true };
    const a = new Match(cfg);
    for (let t = 0; t < 150; t++) a.step();
    const c = Match.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
    for (let t = 0; t < 150; t++) { a.step(); c.step(); }
    expect(JSON.stringify(c.toJSON())).toBe(JSON.stringify(a.toJSON()));
  });
});

describe('Apex under control latency', () => {
  const cfg = (actionDelay: number) => ({ seed: 5, agents: ['apex', 'mpc', 'greedy'].map((policy) => ({ policy })), actionDelay });

  it('predicts within 0.05 u where the head is when the decision takes effect', () => {
    const m = new Match(cfg(4));
    for (let t = 0; t < 90; t++) m.step();
    const a = m.agents[0], s = m.world.snakes[0];
    const cmds = a.committed(m.tick, 4)!;
    expect(cmds.reduce((n, c) => n + c.ticks, 0)).toBe(4);
    const p = new ApexPlanner();
    const plan = p.plan(sceneFromWorld(m.world, s, 480, new Scene()), 0, cmds.map((c) => ({ ...decodeAction(c.action), seconds: c.ticks / 30 })));
    for (let t = 0; t < 4; t++) m.step();
    const root = p.root;
    expect(root.x).toBeCloseTo(s.x, 1); expect(root.y).toBeCloseTo(s.y, 1);
    expect(plan.candidates[plan.best].dead).toBe(false);
  });

  it('has no committed commands without latency', () => {
    const m = new Match(cfg(0));
    for (let t = 0; t < 10; t++) m.step();
    expect(m.agents[0].committed(m.tick, 0)).toBeUndefined();
  });
});
