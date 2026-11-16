import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('./', import.meta.url);
await mkdir(new URL('dist/', root), { recursive: true });
const icon = await readFile(new URL('assets/condition.svg', root));
const html = await readFile(new URL('ui.html', root), 'utf8');
await writeFile(new URL('dist/ui.html', root), html.replace('./assets/condition.svg', `data:image/svg+xml;base64,${icon.toString('base64')}`));
await build({ entryPoints: [fileURLToPath(new URL('code.js', root))], outfile: fileURLToPath(new URL('dist/code.js', root)), target: 'es2017', format: 'iife' });
