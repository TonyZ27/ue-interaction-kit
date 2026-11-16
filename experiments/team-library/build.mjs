import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { foundationUI } from '../foundation/build.mjs';
await build({ entryPoints: [fileURLToPath(new URL('code.ts', import.meta.url))], outfile: fileURLToPath(new URL('dist/code.js', import.meta.url)), bundle: true, format: 'iife', target: 'es2017', define: { FOUNDATION_UI: JSON.stringify(await foundationUI()) } });
