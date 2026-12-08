// Minimal static file server for the DMeet web app (no dependencies).
// Usage: node serve.js   then open http://localhost:3000/
// Use "localhost" (not an IP): browsers only allow camera/mic on https or localhost.
//
// /sdk/* serves the built SDK from packages/core/dist (run `npm run build` in the repo root first).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const SDK_ROOT = path.join(__dirname, '..', 'packages', 'core', 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.map': 'application/json',
};

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const [base, rel] = urlPath.startsWith('/sdk/') ? [SDK_ROOT, urlPath.slice(4)] : [ROOT, urlPath];
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Frontend: http://localhost:${PORT}/`));
