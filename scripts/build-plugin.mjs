import { build } from 'esbuild';
await build({ entryPoints: ['src/plugin/main.ts'], bundle: true, outfile: 'dist/code.js', target: 'es2017', format: 'iife' });
