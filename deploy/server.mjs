// 零依賴靜態伺服器（systemd 託管，僅 bind localhost，由 Traefik HTTPRoute 轉發）。
// 行為對齊先前 nginx.conf：wasm MIME、hash 資產長快取、HTML no-cache、無 SPA fallback。
import { createServer } from 'node:http';
import { existsSync, statSync, createReadStream } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const DIST_DIR = process.env.DIST_DIR ?? new URL('../dist', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PORT = Number(process.env.PORT ?? 4323);
const HOST = process.env.HOST ?? '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.dcm': 'application/dicom',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';

  const filePath = normalize(join(DIST_DIR, pathname));
  if (!filePath.startsWith(normalize(DIST_DIR)) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = extname(filePath).toLowerCase();
  const headers = { 'content-type': MIME[ext] ?? 'application/octet-stream' };
  if (pathname.startsWith('/cs-wasm/') || pathname.startsWith('/_astro/')) {
    headers['cache-control'] = 'public, max-age=31536000, immutable';
  } else if (ext === '.html') {
    headers['cache-control'] = 'no-cache';
  } else if (ext === '.dcm') {
    headers['cache-control'] = 'public, max-age=86400';
  }

  res.writeHead(200, headers);
  createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`dicom-playground static server listening on ${HOST}:${PORT} serving ${DIST_DIR}`);
});
