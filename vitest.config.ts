import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Whole-match determinism tests take seconds on a busy machine.
  test: { testTimeout: 20_000, include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'] } });
