import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replay, type Clip } from './clip';

describe('home page matches', () => {
  it.each(['score', 'hunt', 'survive'])('%s replays to the recorded result', (id) => {
    const clip = JSON.parse(readFileSync(`public/clips/${id}.json`, 'utf8')) as Clip, m = replay(clip);
    while (m.tick < clip.to) m.step();
    expect({ length: Math.round(m.world.snakes[clip.focus].length), kills: m.agents[clip.focus].record.kills }).toEqual(clip.end);
    expect(m.world.snakes[clip.focus].alive).toBe(true);
  });
});
