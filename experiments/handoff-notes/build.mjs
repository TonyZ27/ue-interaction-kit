import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const path = name => fileURLToPath(new URL(name, import.meta.url));
await build({ entryPoints: [path('code.ts')], outfile: path('dist/code.js'), bundle: true, format: 'iife', target: 'es2017' });
const ui = await build({ entryPoints: [path('main.tsx')], bundle: true, write: false, loader: { '.svg': 'dataurl' }, format: 'iife', target: 'es2020' });
const css = await readFile(path('../../src/ui/style.css'), 'utf8') + '\n' + await readFile(path('style.css'), 'utf8');
await writeFile(path('dist/ui.html'), `<!doctype html><html><head><meta charset="UTF-8"><style>${css}</style></head><body><div id="root"></div><script>${ui.outputFiles[0].text}</script></body></html>`);
