// Local preview that behaves like vercel.json: static files plus the /api/live-dashboard rewrite.
// Usage: node dev-server.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2] || 4180);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const upstream = { '/api/live-dashboard': 'https://kyaa.io/api/public/live-dashboard' };

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (upstream[path]) {
    try {
      const response = await fetch(upstream[path]);
      res.writeHead(response.status, { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=15, stale-while-revalidate=60' });
      res.end(await response.text());
    } catch { res.writeHead(502).end(); }
    return;
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`kyaa.world preview http://127.0.0.1:${port}`));
