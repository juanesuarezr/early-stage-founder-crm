#!/usr/bin/env node
// Local server for Early Stage Founder CRM: node bin/server.js (or npm start).
// First run: open the address and create your account in the browser (password + API key, stored in .env). Data lives in ./data (embedded Postgres).
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
if (process.env.VERCEL) { console.error('bin/server.js is for local use only.'); process.exit(1); }
const ROOT = path.join(__dirname, '..');
process.chdir(ROOT);

// Minimal .env (KEY=value, quotes optional); whatever is already in the environment wins.
const ENV = path.join(ROOT, '.env');
if (fs.existsSync(ENV)) for (const l of fs.readFileSync(ENV, 'utf8').split('\n')) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}

// Create the account from the browser (local only: the server listens on 127.0.0.1).
const page = body => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Early Stage Founder CRM</title><link rel=icon href=/icon.svg>
<body style="font:15px system-ui;background:#f6f7f9;color:#12141c;display:grid;place-items:center;min-height:100vh;margin:0"><main style="width:min(360px,90vw)"><img src="/icon.svg" width="40" height="40" alt="" style="border-radius:10px;margin-bottom:12px">${body}<script src=/i18n-en.js></script><script src=/i18n-es.js></script><script src=/i18n.js></script></main>`;
const form = msg => page(`<h1 style="font-size:22px;margin:0 0 6px">Crea tu cuenta</h1><p style="color:#656b7c;margin:0 0 16px">Elige la contraseña de tu CRM. Se guarda solo en tu computador.</p>
<form method=post action=/setup style="display:grid;gap:10px"><input name=pw type=password placeholder="Contraseña (mínimo 8 characters)" minlength=8 required autofocus style="padding:10px;border:1px solid #12141c;border-radius:10px"><input name=pw2 type=password placeholder="Repite la contraseña" required style="padding:10px;border:1px solid #12141c;border-radius:10px">
<button style="padding:10px;border:0;background:#3f4ed8;color:#fff;border-radius:999px;cursor:pointer">Crear cuenta</button><div style="color:#b91c1c">${msg || ''}</div></form>`);
function createAccount(pw) {
  const key = crypto.randomBytes(24).toString('hex');
  fs.appendFileSync(ENV, `CRM_PASSWORD=${pw}\nCRM_API_KEY=${key}\n`, { mode: 0o600 });
  fs.chmodSync(ENV, 0o600);
  Object.assign(process.env, { CRM_PASSWORD: pw, CRM_API_KEY: key });
  return key;
}
const readBody = req => new Promise(res => { let b = ''; req.on('data', c => b += c); req.on('end', () => res(new URLSearchParams(b))); });
const html = (res, code, h) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(h); };

// Only these files of the folder are served as static files; the API resolves everything else.
const STATIC = { '/icon.svg': 'image/svg+xml', '/icon.png': 'image/png', '/favicon.ico': 'image/x-icon', '/mods.js': 'text/javascript', '/val.js': 'text/javascript', '/pilot.js': 'text/javascript', '/interview.js': 'text/javascript', '/copilot.js': 'text/javascript', '/i18n.js': 'text/javascript', '/i18n-en.js': 'text/javascript', '/i18n-es.js': 'text/javascript' };

(() => {
  const handler = require('../api/index.js');
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (req.method === 'GET' && STATIC[p]) { res.writeHead(200, { 'Content-Type': STATIC[p] + '; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(fs.readFileSync(path.join(ROOT, p))); }
    if (!process.env.CRM_PASSWORD) {   // no account yet: everything leads to the form
      if (p === '/setup' && req.method === 'POST') {
        const f = await readBody(req), pw = f.get('pw') || '';
        if (pw.length < 8) return html(res, 400, form('The password must be at least 8 characters.'));
        if (pw !== f.get('pw2')) return html(res, 400, form('The passwords do not match.'));
        const key = createAccount(pw);
        return html(res, 200, page(`<h1 style="font-size:22px;margin:0 0 6px">Cuenta creada</h1><p>Esta es tu llave de API para scripts y agentes de IA. No se vuelve a mostrar.</p><p><code style="word-break:break-all">${key}</code></p><p><a href=/ style="color:#12141c">Entrar al CRM →</a></p>`));
      }
      return html(res, 200, form());
    }
    handler(req, res).catch(e => { console.error(e); res.writeHead(500); res.end('server error'); });
  });
  const port = +process.env.PORT || 3000, host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log(`\nEarly Stage Founder CRM → http://${host === '0.0.0.0' ? 'localhost' : host}:${port}\n${process.env.CRM_PASSWORD ? '' : 'Abre esa dirección para crear tu cuenta.\n'}Ctrl+C para detenerlo. Datos en ${process.env.DATA_DIR || path.join(ROOT, 'data')}`));
})();
