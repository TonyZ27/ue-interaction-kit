// Development-only local receiver. No Figma data is sent to an external service.
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
const page = new URL('capture.html', import.meta.url);
const payload = new URL('payload.html', import.meta.url);
http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(await readFile(page));
  } else if (req.method === 'POST' && req.url === '/capture') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2_000_000) { res.writeHead(413).end(); return; }
    }
    const { html } = JSON.parse(body);
    if (typeof html !== 'string' || !html.includes('(figma)') || !html.includes('(figmeta)')) {
      res.writeHead(400).end('Not a Figma native clipboard payload');
      return;
    }
    await writeFile(payload, html);
    console.log(JSON.stringify({ saved: 'payload.html', bytes: Buffer.byteLength(html) }));
    res.end('已保存自有 Foundation 的 HTML 剪贴板数据。');
  } else { res.writeHead(404).end(); }
}).listen(4174, '127.0.0.1', () => console.log('Foundation capture: http://127.0.0.1:4174'));
