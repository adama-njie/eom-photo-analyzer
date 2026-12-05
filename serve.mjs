import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const host = '127.0.0.1';
const port = 4173;
const dist = new URL('./dist/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const index = await readFile(new URL('index.html', dist)).catch(() => null);
if (!index) {
  console.error('Cannot find dist/index.html. Extract all files or run npm.cmd run build first.');
  process.exit(1);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src https://generativelanguage.googleapis.com; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (req.headers.host !== `${host}:${port}`) { res.writeHead(400).end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  const path = req.url?.split('?')[0] ?? '';
  const root = path === '/' || path === '/index.html';
  const type = root ? types['.html'] : types[extname(path)];
  const body = root ? index : (type && /^\/assets\/[\w.-]+$/.test(path)
    ? await readFile(new URL(path.slice(1), dist)).catch(() => null) : null);
  if (!body) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
});
server.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
server.listen(port, host, () => console.log(`Polling Station Results Review: http://${host}:${port}/ (Ctrl+C to stop)`));
