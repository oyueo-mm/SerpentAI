import { describe, expect, it } from 'vitest';
import { Match } from '../../sim/match';
import { World } from '../../sim/world';
import { decodeAction, encodeAction } from '../../policy/action';
import { SurvivorPolicy } from './survivor';

describe('Survivor', () => {
  it('coils when it is long enough, and stays in place', () => {
    const w = new World({ foodTarget: 0 }, 1, { fillFood: false });
    const s = w.addSnake({ x: 1500, y: 1500, heading: 0, length: 900 });
    const p = new SurvivorPolicy();
    let prev = encodeAction(0, false);
    const reasons: (string | undefined)[] = [];
    for (let t = 0; t < 120; t++) {
      const d = p.decide({ world: w, self: s, prevAction: prev, holdTicks: 3 } as Parameters<SurvivorPolicy['decide']>[0]);
      reasons.push(d.debug?.reason);
      prev = d.action;
      const { turn, boost } = decodeAction(d.action);
      for (let k = 0; k < 3; k++) w.step([{ turn, boost }]);
    }
    expect(reasons.slice(-60).every((r) => r === 'coil')).toBe(true);
    expect(Math.hypot(s.x - 1500, s.y - 1500)).toBeLessThan(300);
    expect(s.alive).toBe(true);
  });

  it('is deterministic through save and restore', () => {
    const a = new Match({ seed: 5, agents: ['apex-survivor', 'greedy', 'hybrid', 'aggressive'].map((policy) => ({ policy })), respawn: true });
    for (let t = 0; t < 200; t++) a.step();
    const c = Match.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
    for (let t = 0; t < 200; t++) { a.step(); c.step(); }
    expect(JSON.stringify(c.toJSON())).toBe(JSON.stringify(a.toJSON()));
  });
});
