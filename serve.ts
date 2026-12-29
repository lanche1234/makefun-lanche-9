// Minimal offline static server for Rockline's game/ directory (Node 22+, standard library only).
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const portFlag = process.argv.indexOf('--port');
const portArg = portFlag >= 0 ? Number(process.argv[portFlag + 1]) : 8080;
const listenPort = Number.isInteger(portArg) && portArg > 0 && portArg < 65536 ? portArg : 8080;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const target = resolve(join(rootDir, normalize(pathname)));
  if (target !== rootDir && !target.startsWith(rootDir + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const st = statSync(target);
    if (!st.isFile()) throw new Error('not a regular file');
    res.writeHead(200, {
      'content-type': MIME_TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    createReadStream(target).pipe(res);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(listenPort, '127.0.0.1', () => {
  console.log(`Rockline: Last Stone serving game/ at http://localhost:${listenPort}`);
});
