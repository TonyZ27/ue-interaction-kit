import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const base = new URL('./', import.meta.url);
await mkdir(new URL('dist/', base), { recursive: true });
const ui = await readFile(new URL('ui.html', base), 'utf8');
await build({ entryPoints: [fileURLToPath(new URL('code.ts', base))], outfile: fileURLToPath(new URL('dist/code.js', base)), bundle: true, format: 'iife', target: 'es2017', define: { DROP_UI: JSON.stringify(ui) } });
await writeFile(new URL('dist/ui.html', base), ui);
