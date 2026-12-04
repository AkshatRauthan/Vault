import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildRoot = path.join(projectRoot, 'dist');
const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function findFile(urlPath) {
  const decodedPath = decodeURIComponent(urlPath);
  const relativePath = decodedPath.replace(/^\/+/, '');
  const requestedPath = path.resolve(buildRoot, relativePath || '.');
  if (requestedPath !== buildRoot && !requestedPath.startsWith(`${buildRoot}${path.sep}`)) {
    return null;
  }

  try {
    const info = await stat(requestedPath);
    if (info.isDirectory()) {
      const indexPath = path.join(requestedPath, 'index.html');
      const indexInfo = await stat(indexPath);
      return { filePath: indexPath, info: indexInfo, isSpaFallback: false };
    }
    if (info.isFile()) return { filePath: requestedPath, info, isSpaFallback: false };
  } catch {
    // Client-side routes resolve to the built index document below.
  }

  const indexPath = path.join(buildRoot, 'index.html');
  try {
    const info = await stat(indexPath);
    if (info.isFile()) return { filePath: indexPath, info, isSpaFallback: true };
  } catch {
    return null;
  }
  return null;
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Method not allowed');
    return;
  }

  let pathname;
  try {
    pathname = new URL(request.url || '/', `http://${request.headers.host || `${host}:${port}`}`).pathname;
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Invalid request URL');
    return;
  }

  let found;
  try {
    found = await findFile(pathname);
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Invalid path');
    return;
  }

  if (!found) {
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('Vault frontend build not found. Run "npm run build" first.');
    return;
  }

  const extension = path.extname(found.filePath).toLowerCase();
  const isHtml = extension === '.html';
  const isHashedAsset = found.filePath.includes(`${path.sep}assets${path.sep}`);
  response.writeHead(200, {
    'Content-Type': mimeTypes[extension] || 'application/octet-stream',
    'Content-Length': found.info.size,
    'Cache-Control': isHtml ? 'no-cache' : isHashedAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });

  if (request.method === 'HEAD') {
    response.end();
    return;
  }

  createReadStream(found.filePath)
    .on('error', () => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    })
    .pipe(response);
});

server.listen(port, host, () => {
  process.stdout.write(`Vault frontend build is being served from ${buildRoot}\n`);
  process.stdout.write(`Local: http://localhost:${port}\n`);
});
