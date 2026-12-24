import { describe, expect, it, vi } from 'vitest';
import { RULE_PROFILES } from '../sim/profiles';
import { DEFAULT_RULES, makeRules, speedFor, turnRateFor } from '../sim/config';
import { World } from '../sim/world';
import { mockPage } from './mockPage';
import { SCALE, SlitherPilot, cruiseSpeed, turnRate, type GamePage } from './slither';

const rules = RULE_PROFILES['slither-like'];

describe('Slither-style page adapter', () => {
  it('uses the same movement formulas as the slither-like rule profile', () => {
    const R = makeRules(rules);
    for (const L of [420, 1500, 6000]) {
      const sc = Math.min(6, (L / R.startLength) ** R.radiusExponent);
      expect(speedFor(R, L, false) / cruiseSpeed(sc)).toBeCloseTo(1, 2);
      expect(turnRateFor(R, L) / turnRate(sc)).toBeCloseTo(1, 3);
    }
    expect(turnRateFor(DEFAULT_RULES, 5000)).toBe(DEFAULT_RULES.maxTurnRate); // rules-v1 is unaffected
  });

  it('reads own state, bodies, heads and food from the page, for old and new global names', () => {
    const w = new World({ ...rules, foodTarget: 0 }, 1, { fillFood: false });
    w.addSnake({ x: 2000, y: 2000, heading: 0 });
    w.addSnake({ x: 2300, y: 2000, heading: Math.PI / 2 });
    w.addPellet(2100, 2000, 4, 'natural', -1);
    w.step([]);
    const p = mockPage(w, 0);
    for (const page of [p, { snake: p.slither, snakes: p.slithers, foods: p.foods, grd: p.grd } as GamePage]) {
      const s = new SlitherPilot(0).readScene(page)!;
      expect(s.x).toBeCloseTo(w.snakes[0].x * SCALE, 6);
      expect(s.r).toBeCloseTo(10, 1);
      expect(s.length).toBeCloseTo(420 * SCALE, 0);
      expect(s.heads).toHaveLength(1);
      expect(s.nFood).toBe(1);
      expect(s.fv[0]).toBeCloseTo(4, 6);
    }
  });

  it('issues pointer and boost commands only, and none while not playing', () => {
    const w = new World(rules, 2);
    w.addSnake({ x: 2000, y: 2000, heading: 0 });
    w.step([]);
    const page = mockPage(w, 0);
    page.setAcceleration = vi.fn();
    const pilot = new SlitherPilot();
    const c = pilot.decide(page)!;
    SlitherPilot.apply(page, c);
    expect(Math.hypot(page.xm!, page.ym!)).toBeCloseTo(200, 6);
    expect(page.setAcceleration).toHaveBeenCalledTimes(1);
    expect(pilot.decide({ slither: null })).toBeNull();
    expect(pilot.decide({})).toBeNull();
  });

  it('survives a minute among bots through the page interface with 100 ms latency', () => {
    const w = new World(rules, 11);
    for (let i = 0; i < 9; i++) w.addSnake();
    const pilot = new SlitherPilot(0.1), queue: { at: number; heading: number; boost: boolean }[] = [];
    let cur = { heading: w.snakes[0].heading, boost: false };
    const L0 = w.snakes[0].length;
    for (let t = 0; t < 1800 && w.snakes[0].alive; t++) {
      if (t % 2 === 0) { const c = pilot.decide(mockPage(w, 0)); if (c) queue.push({ at: t + 3, ...c }); }
      while (queue.length && queue[0].at <= t) cur = queue.shift()!;
      w.step(w.snakes.map((s) => (s.id === 0 ? { targetHeading: cur.heading, boost: cur.boost } : { turn: 0.6 * Math.sin(t / 40 + s.id) })));
    }
    expect(w.snakes[0].alive).toBe(true);
    expect(w.snakes[0].length).toBeGreaterThan(L0 * 1.5);
  }, 60000);
});
