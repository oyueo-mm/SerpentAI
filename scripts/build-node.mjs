// Bundles the TypeScript engine for Node: the RL bridge (driven by Python) and the CLI tools.
import { build } from 'esbuild';

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node20', sourcemap: true, logLevel: 'warning' };
await Promise.all([
  build({ ...common, entryPoints: ['rl/bridge/bridge.ts'], outfile: 'rl/bridge/dist/bridge.mjs' }),
  build({ ...common, entryPoints: ['src/cli/tournament.ts'], outfile: 'dist-node/tournament.mjs' }),
  build({ ...common, entryPoints: ['src/cli/benchmark.ts'], outfile: 'dist-node/benchmark.mjs' }),
  build({ ...common, entryPoints: ['src/cli/golden.ts'], outfile: 'dist-node/golden.mjs' }),
  build({ ...common, entryPoints: ['src/cli/lab.ts'], outfile: 'dist-node/lab.mjs' }),
  build({ ...common, entryPoints: ['src/cli/evolve.ts'], outfile: 'dist-node/evolve.mjs' }),
  build({ ...common, entryPoints: ['src/cli/online.ts'], outfile: 'dist-node/online.mjs' }),
  build({ ...common, entryPoints: ['src/cli/clips.ts'], outfile: 'dist-node/clips.mjs' }),
]);
console.log('built rl/bridge/dist/bridge.mjs and dist-node/{tournament,benchmark,golden,lab,evolve,online,clips}.mjs');
