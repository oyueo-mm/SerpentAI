import { expect, test } from 'vitest';
import { samplePath } from './WormTitle';

test('letter paths are sampled evenly from start to end', () => {
  const p = samplePath('M0 0L40 0C60 0 60 30 40 30', 5);
  expect(p[0]).toEqual([0, 0]);
  expect(p[p.length - 1]).toEqual([40, 30]);
  for (let i = 1; i < p.length - 1; i++) expect(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])).toBeCloseTo(5, 0);
});
