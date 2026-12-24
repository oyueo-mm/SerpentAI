// Bundles the TypeScript engine for Node: the RL bridge (driven by Python) and the CLI tools.
import { build } from 'esbuild';

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node20', sourcemap: true, logLevel: 'warning' };
await Promise.all([
  build({ ...common, entryPoints: ['rl/bridge/bridge.ts'], outfile: 'rl/bridge/dist/bridge.mjs' }),
  build({ ...common, entryPoints: ['src/cli/tournament.ts'], outfile: 'dist-node/tournament.mjs' }),
  build({ ...common, entryPoints: ['src/cli/benchmark.ts'], outfile: 'dist-node/benchmark.mjs' }),
  build({ ...common, entryPoints: ['src/cli/golden.ts'], outfile: 'dist-node/golden.mjs' }),
  build({ ...common, entryPoints: ['src/cli/bridge-eval.ts'], outfile: 'dist-node/bridge-eval.mjs' }),
  build({ ...common, entryPoints: ['src/cli/lab.ts'], outfile: 'dist-node/lab.mjs' }),
]);
// Browser user script (docs/SLITHER.md).
await build({
  bundle: true, platform: 'browser', format: 'iife', target: 'es2022', logLevel: 'warning', entryPoints: ['src/bridge/userscript.ts'], outfile: 'dist-userscript/serpent-apex.user.js',
  banner: { js: '// ==UserScript==\n// @name         SerpentAI Apex\n// @namespace    serpentai\n// @version      1.0\n// @description  Steers your own snake with the SerpentAI Apex planner (T = on/off)\n// @match        *://slither.io/*\n// @run-at       document-end\n// @grant        none\n// ==/UserScript==' },
});
console.log('built rl/bridge/dist/bridge.mjs and dist-node/{tournament,benchmark,golden,lab}.mjs');
