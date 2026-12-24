import { describe, expect, it } from 'vitest';
import { LearnerEnv } from '../../rl/bridge/envs';
import { ApexPolicy } from '../ai/apex';
import { ApexPlanner, DEFAULT_APEX } from '../ai/apex/planner';
import { sceneFromWorld } from '../ai/apex/fromWorld';
import { Scene } from '../ai/apex/scene';
import { World } from '../sim/world';
import { GAUNTLET, SEED_ROLES, gauntletConfig } from './gauntlet';

describe('gauntlet', () => {
  it.each(Object.keys(GAUNTLET))('%s runs and is deterministic', (name) => {
    const run = () => {
      const env = new LearnerEnv(gauntletConfig(name, SEED_ROLES, 25), new Map());
      env.setLearner(new ApexPolicy(SEED_ROLES.hunter));
      env.reset(11);
      for (;;) { const r = env.step(8); if (r.info) return { info: r.info, w: env.match.world.snakes.map((s) => [s.x, s.y, s.length]), n: env.match.agents.length }; }
    };
    const a = run();
    expect(run()).toEqual(a);
    expect(a.n).toBe(1 + GAUNTLET[name].opponents!.length);
  }, 60000);

  it('hunting weights pull the plan in front of a passing opponent', () => {
    const w = new World({ foodTarget: 0 }, 1, { fillFood: false });
    w.addSnake({ x: 1500, y: 1500, heading: 0, length: 900 });
    w.addSnake({ x: 1500, y: 1700, heading: 0, length: 400 });
    const turn = (wHunt: number) => new ApexPlanner({ ...DEFAULT_APEX, wHunt }).plan(sceneFromWorld(w, w.snakes[0], 480, new Scene())).turn;
    expect(turn(200)).toBeGreaterThan(turn(0));
  });
});
