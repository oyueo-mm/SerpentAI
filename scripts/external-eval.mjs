// Builds src/cli/external.ts against a local clone of SLITHER.VS and runs it.
//   git clone https://github.com/adylevy/slither-vs-bots <dir> && node scripts/external-eval.mjs <dir> --games 24
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const [dir, ...rest] = process.argv.slice(2);
if (!dir) throw new Error('usage: node scripts/external-eval.mjs <clone of adylevy/slither-vs-bots> [options]');
await build({ entryPoints: ['src/cli/external.ts'], outfile: 'dist-node/external.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  alias: { 'external-game': resolve(dir, 'services/GameEngine.ts') } });
process.exit(spawnSync(process.execPath, ['dist-node/external.mjs', ...rest], { stdio: 'inherit' }).status ?? 1);
