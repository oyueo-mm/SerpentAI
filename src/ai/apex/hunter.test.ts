import { describe, expect, it } from 'vitest';
import { Match } from '../../sim/match';
import { World } from '../../sim/world';
import { DEFAULT_PREY, PreyModel } from './prey';
import { Scene } from './scene';
import { sceneFromWorld } from './fromWorld';

/** One opponent that either flies straight on or zigzags; returns the trust in "keeps turning as it does now". */
function trust(turn: (t: number) => number): number {
  const w = new World({ foodTarget: 0 }, 1, { fillFood: false });
  const me = w.addSnake({ x: 1500, y: 1500, heading: 0, length: 400 });
  w.addSnake({ x: 1200, y: 1300, heading: 0, length: 300 });
  const m = new PreyModel(DEFAULT_PREY), s = new Scene();
  for (let t = 0; t < 30; t++) {
    sceneFromWorld(w, me, 480, s);
    m.build(s, 80, s.x - 480, s.y - 480, 0.1);
    for (let k = 0; k < 3; k++) w.step([{ turn: 0, boost: false }, { turn: turn(t), boost: false }]);
  }
  return (m.getState() as { known: [number, { hold: number }][] }).known[0][1].hold;
}

describe('Hunter', () => {
  it('learns which opponents are predictable', () => {
    const steady = trust(() => 0), jumpy = trust((t) => (t % 2 ? 1 : -1));
    expect(steady).toBeGreaterThan(0.7);
    expect(jumpy).toBeLessThan(0.3);
  });

  it('is deterministic through save and restore', () => {
    const a = new Match({ seed: 5, agents: ['apex-hunter', 'greedy', 'random', 'hybrid', 'aggressive'].map((policy) => ({ policy })), respawn: true });
    for (let t = 0; t < 200; t++) a.step();
    const c = Match.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
    for (let t = 0; t < 200; t++) { a.step(); c.step(); }
    expect(JSON.stringify(c.toJSON())).toBe(JSON.stringify(a.toJSON()));
  });
});
