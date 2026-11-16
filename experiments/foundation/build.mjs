import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export async function foundationUI() {
  let payload = '';
  try { payload = await readFile(new URL('payload.html', import.meta.url), 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (payload && (!payload.includes('(figma)') || !payload.includes('(figmeta)'))) throw new Error('Invalid native clipboard payload');
  return (await readFile(new URL('ui.html', import.meta.url), 'utf8')).replace('__FOUNDATION_PAYLOAD__', JSON.stringify(payload).replaceAll('<', '\\u003c'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ui = await foundationUI();
  await mkdir(new URL('dist', import.meta.url), { recursive: true });
  await writeFile(new URL('dist/ui.html', import.meta.url), ui);
  await build({ entryPoints: [fileURLToPath(new URL('code.ts', import.meta.url))], outfile: fileURLToPath(new URL('dist/code.js', import.meta.url)), bundle: true, format: 'iife', target: 'es2017', define: { FOUNDATION_UI: JSON.stringify(ui) } });
}
