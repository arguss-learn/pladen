// Servidor local de desarrollo para PLADEN.
// Sirve archivos estáticos y recibe logs del navegador para depuración.
// Solo para desarrollo: no forma parte del despliegue de la PWA.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LOG_DIR = path.join(ROOT, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'pladen-debug.log');
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 64 * 1024;
const MAX_LOG_BYTES = 5 * 1024 * 1024; // Rotar al superar 5 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function rotateLogIfNeeded() {
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > MAX_LOG_BYTES) {
      const backup = path.join(LOG_DIR, 'pladen-debug.old.log');
      fs.renameSync(LOG_FILE, backup);
    }
  } catch (error) {
    console.error('[dev-server] Error al rotar log:', error.message);
  }
}

function appendLog(entries) {
  ensureLogDir();
  rotateLogIfNeeded();
  const list = Array.isArray(entries) ? entries : [entries];
  const lines = list.map(entry => {
    if (entry && typeof entry === 'object') {
      const time = entry.timestamp || new Date().toISOString();
      const level = entry.level || 'INFO';
      const module = entry.module || 'App';
      const message = entry.message || '';
      const data = entry.data !== null && entry.data !== undefined
        ? ` ${JSON.stringify(entry.data)}`
        : '';
      return `[${time}] [${level}] [${module}] ${message}${data}`;
    }
    return `[${new Date().toISOString()}] ${String(entry)}`;
  });
  fs.appendFileSync(LOG_FILE, lines.join('\n') + '\n', 'utf8');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let relativePath = decodeURIComponent(pathname);
  if (relativePath === '/') relativePath = '/index.html';

  const filePath = path.resolve(ROOT, '.' + relativePath);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/__debug-log') {
    if (req.method === 'POST') {
      let body = '';
      let tooLarge = false;

      req.on('data', chunk => {
        body += chunk;
        if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
          tooLarge = true;
          req.destroy();
        }
      });

      req.on('end', () => {
        if (tooLarge) return;
        try {
          appendLog(JSON.parse(body));
          sendJson(res, 200, { ok: true });
        } catch (error) {
          // Aceptar texto plano si no es JSON válido
          try {
            appendLog(body);
            sendJson(res, 200, { ok: true });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err.message });
          }
        }
      });

      req.on('error', () => {
        if (!res.headersSent) sendJson(res, 400, { ok: false });
      });
      return;
    }

    if (req.method === 'GET') {
      try {
        const content = fs.existsSync(LOG_FILE)
          ? fs.readFileSync(LOG_FILE, 'utf8')
          : '';
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(content);
      } catch (error) {
        sendJson(res, 500, { ok: false, error: error.message });
      }
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`[dev-server] PLADEN en http://localhost:${PORT}`);
  console.log(`[dev-server] Log de depuración: ${LOG_FILE}`);
  console.log('[dev-server] El log a archivo solo funciona en localhost.');
});
