// Serves this folder at http://localhost:8080 so KIKO (which runs on web pages, not file:// pages) can see it.
// Local only. Usage: node demo/serve.cjs
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css' };
const port = Number(process.env.PORT) || 8080;
http.createServer((req, res) => {
  const name = path.basename(decodeURIComponent(req.url.split('?')[0])) || 'index.html';
  const file = path.join(root, /^[\w.-]+\.(html|css)$/.test(name) ? name : 'index.html');
  fs.readFile(file, (e, data) => { res.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(file)] || 'text/plain' }); res.end(e ? 'Not found' : data); });
}).listen(port, '127.0.0.1', () => console.log(`KIKO demo: http://localhost:${port}`));
