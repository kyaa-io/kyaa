// Local preview that behaves like vercel.json: static files plus the /api/live-dashboard rewrite.
// Usage: node dev-server.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2] || 4180);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
// The same response headers the deployment sends, so the Content-Security-Policy is exercised here too.
const { headers } = JSON.parse(await readFile(new URL('vercel.json', import.meta.url), 'utf8'));
const security = Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value]));
// The monthly file exists only on the live site (written there by stats-job/), so the preview reads that one.
const upstream = { '/api/live-dashboard': 'https://kyaa.io/api/public/live-dashboard', '/live/stats-monthly.json': 'https://kyaa.world/live/stats-monthly.json' };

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
    const body = await readFile(file);
    const type = { ...security, 'content-type': types[extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
      res.writeHead(206, { ...type, 'content-range': `bytes ${start}-${end}/${body.length}` });
      return res.end(body.subarray(start, end + 1));
    }
    res.writeHead(200, type);
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`kyaa.world preview http://127.0.0.1:${port}`));
