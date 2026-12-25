// CRM on Vercel: cookie login for the screen, Bearer key (read/update only) for the agent.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const validation = require('../lib/validation');
const interviews = require('../lib/interviews');
const records = require('../lib/records');
const deals = require('../lib/deals'), accels = require('../lib/accels');
const mcp = require('../lib/mcp');
const copilot = require('../lib/copilot');
const accounts = require('../lib/accounts');
const query = require('../lib/db');   // Neon (DATABASE_URL) o Postgres embebido en ./data

const STATUS = ['Nuevo', 'Contactado', 'Respondió', 'Agendado', 'Entrevistado', 'Descartado'];
const CRM = ['Candidatos', 'Interviews', 'Design partners', 'Inversionistas'];
const FIELDS = ['brief', 'brief_src', 'status', 'notes', 'next', 'contacted', 'email', 'phone', 'linkedin', 'crm', 'transcript', 'summary', 'pains', 'country'];

let ready;
async function db(text, params) {
  ready ||= (async () => {
    for (const ddl of Object.values(require('../lib/schema'))) await query(ddl);
  })().catch(e => { ready = null; throw e; });
  await ready;
  return query(text, params);
}

const secure = req => req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';   // Safari no guarda cookies Secure en http://localhost
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => !!b && crypto.timingSafeEqual(hash(a), hash(b));
// Two screen accesses: the owner, and the agent (view and update; no deleting or creating).
const session = (pw, role = 'session') => crypto.createHmac('sha256', pw || '').update(role).digest('hex');
const agentSession = () => session(process.env.CRM_AGENT_PASSWORD, 'agent');

const send = (res, code, body, type = 'application/json', extra = {}) => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY', ...extra });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function read(req) {
  if (req.body !== undefined) return req.body;
  let s = '';
  for await (const c of req) s += c;
  try { return JSON.parse(s); } catch { return Object.fromEntries(new URLSearchParams(s)); }
}

const login = (res, code, msg = '') => send(res, code, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Early Stage Founder CRM</title><link rel="icon" type="image/svg+xml" href="/icon.svg"><link rel="icon" type="image/png" sizes="128x128" href="/icon.png">
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;font:15px system-ui;color:#12141c">
<form method="post" action="/login" style="display:grid;gap:12px;width:280px"><div style="display:flex;align-items:center;gap:10px"><img src="/icon.svg" width="32" height="32" alt="" style="border-radius:8px"><b style="font:700 20px system-ui">Founder CRM</b></div>
<label for="p">Contraseña del CRM</label><input id="p" name="password" type="password" autocomplete="current-password" required autofocus style="padding:10px;border:1px solid #dfe2ec;border-radius:10px">
<button style="padding:10px;border:1px solid #12141c;background:#3f4ed8;color:#fff;border-radius:999px;cursor:pointer">Entrar</button><div style="color:#b91c1c">${msg}</div></form><script src="/i18n-en.js"></script><script src="/i18n-es.js"></script><script src="/i18n.js"></script>`, 'text/html; charset=utf-8');

const record = (who, id, changes) => db('insert into log (who, lead_id, changes) values ($1, $2, $3)', [who, id, JSON.stringify('transcript' in changes ? { ...changes, transcript: `${changes.transcript.length} characters` } : changes)]);

// For MCP with edit permission: it calls the same endpoints as the agent (same rules, validations and log).
const internal = req => (method, path, body) => new Promise((resolve, reject) => {   // calls the API itself with the key (or, in multi-user mode, inside the current account)
  let code; const st = query.als.getStore(), go = () => core({ method, url: path, headers: { authorization: 'Bearer ' + process.env.CRM_API_KEY, host: req.headers.host, 'x-via': 'mcp' }, body }, { writeHead: c => { code = c; }, end: b => { try { resolve({ code, body: b ? JSON.parse(b) : null }); } catch (e) { reject(e); } } });
  (st ? query.als.run({ ...st, via: 'key' }, go) : go()).catch(reject); });

const core = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method;
    if (m === 'GET' && p === '/' && process.env.MULTIUSER !== '1' && (!process.env.CRM_PASSWORD || !process.env.DATABASE_URL && process.env.VERCEL)) return send(res, 503, '<!doctype html><meta charset=utf-8><title>Early Stage Founder CRM</title><body style="font:15px system-ui;max-width:520px;margin:12vh auto;padding:0 20px;color:#12141c"><h1 style="font-size:22px">Instancia sin configurar</h1><p>Define estas variables de entorno en tu hosting y vuelve a desplegar:</p><ul><li><code>CRM_PASSWORD</code>: tu contraseña</li><li><code>CRM_API_KEY</code>: llave para scripts y agentes (cadena larga aleatoria)</li><li><code>DATABASE_URL</code>: base Postgres (por ejemplo Neon)</li></ul><p>Para usarlo sin hosting: <code>npm start</code> en local. Guía: README del proyecto.</p>', 'text/html; charset=utf-8');
    if (p === '/login' && m === 'POST') {
      const { password } = await read(req) || {};
      const value = same(password, process.env.CRM_PASSWORD) ? session(process.env.CRM_PASSWORD) : same(password, process.env.CRM_AGENT_PASSWORD) ? agentSession() : null;
      if (!value) { await new Promise(r => setTimeout(r, 800)); return login(res, 401, 'Incorrect password'); }
      return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `s=${value}; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=2592000` });
    }
    if (p === '/logout' && m === 'POST') return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `s=; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=0` });
    // MCP for ChatGPT/Claude: its own authentication (OAuth, crm:read scope); it uses neither the cookie nor the agent key.
    if (p === '/mcp' || p.startsWith('/oauth/') || /^\/\.well-known\/(oauth-|openid-configuration)/.test(p)) return mcp.handle(db, req, m, p, m === 'POST' ? await read(req) : null, (c, b, t, x) => send(res, c, b, t, x), { STATUS, CRM, api: internal(req), ...(process.env.MULTIUSER === '1' && { login: accounts.login, scope: accounts.scope }) });
    const acct = query.als.getStore()?.via;   // modo multiusuario: ya autenticado por multi() ('cookie' | 'key')
    const cookie = /(?:^|;\s*)s=([0-9a-f]{64})/.exec(req.headers.cookie || '')?.[1];
    const owner = acct ? acct === 'cookie' : !!process.env.CRM_PASSWORD && !!cookie && same(cookie, session(process.env.CRM_PASSWORD));
    const limited = !acct && !owner && !!process.env.CRM_AGENT_PASSWORD && !!cookie && same(cookie, agentSession());
    const user = owner || limited, who = limited ? 'agente-pantalla' : 'pantalla';
    const agent = acct ? acct === 'key' : same((req.headers.authorization || '').replace(/^Bearer /, ''), process.env.CRM_API_KEY);
    const aw = req.headers['x-via'] === 'mcp' ? 'agente-mcp' : 'agente';   // who writes in the log: the agent through the API, or Claude/ChatGPT through MCP

    // Public survey: no session, only what the survey itself publishes.
    const pub = /^\/s\/([a-z0-9-]{4,40})$/.exec(p);
    if (pub && m === 'GET') return records.publicGet(db, pub[1], (c, b, t) => send(res, c, b, t));
    if (p === '/api/survey-response' && m === 'POST') return records.publicPost(db, await read(req), crypto.randomUUID(), (c, b) => send(res, c, b));
    if (p.startsWith('/api/copilot/')) return owner ? copilot.handle(db, { STATUS, CRM, api: internal(req) }, m, p, m === 'GET' ? null : await read(req), (c, b) => send(res, c, b), new Date().toISOString().slice(0, 10)) : send(res, 401, { error: 'login' });
    if (p === '/api/me') return user ? send(res, 200, { role: owner ? 'owner' : 'agent' }) : send(res, 401, { error: 'login' });

    if (p === '/' && m === 'GET') return user ? send(res, 200, fs.readFileSync(path.join(process.cwd(), 'ui/app.html')), 'text/html; charset=utf-8') : login(res, 200);

    // Link a survey response to a contact: agent key only, only {contact}, it never changes or overwrites another link.
    const sr = /^\/api\/survey-responses\/([^/]+)\/contact$/.exec(p);
    if (sr) {
      if (!agent) return send(res, user ? 403 : 401, { error: user ? 'no permission' : 'unauthorized' });
      if (m !== 'PATCH') return send(res, 405, { error: 'método' });
      const b = await read(req), uid = decodeURIComponent(sr[1]);
      if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).join() !== 'contact' || !Number.isSafeInteger(b.contact)) return send(res, 400, { error: 'Only {"contact": numeric id} is accepted' });
      const [r] = await db('select uid, kind, data from records where uid = $1', [uid]);
      if (!r || r.kind !== 'resp') return send(res, 404, { error: 'The response does not exist' });
      if (!(await db('select data from leads where id = $1', [b.contact])).length) return send(res, 404, { error: 'The contact does not exist' });
      // the condition is in the UPDATE: two simultaneous calls cannot link two different contacts
      const up = await db("update records set data = data || $2::jsonb, updated_at = now() where uid = $1 and kind = 'resp' and coalesce(data->>'contact', '') in ('', $3) returning uid", [uid, JSON.stringify({ contact: b.contact }), String(b.contact)]);
      if (!up.length) return send(res, 409, { error: 'The response is already linked to another contact' });
      return send(res, 200, { ok: true, uid, contact: b.contact });
    }

    // Screen: session only.
    // shortcut: it brings the transcripts with the list; split them out if the response nears 4.5 MB (Vercel limit).
    if (p === '/api/state') {
      if (!user) return send(res, 401, { error: 'login' });
      if (m === 'GET') { return send(res, 200, { leads: (await db('select data from leads order by id')).map(r => r.data), log: {} }); }
      if (m === 'PATCH') {
        const { up = [], del = [] } = await read(req) || {};
        if (limited) {
          if (del.length) return send(res, 403, { error: 'no permission to delete' });
          const have = new Set((await db('select id from leads')).map(r => r.id));
          if (up.some(l => !have.has(l.id) || Object.keys(l).some(k => k !== 'id' && !FIELDS.includes(k)))) return send(res, 403, { error: 'no permission' });
        }
        for (const id of del) if (await interviews.has(db, id)) return send(res, 409, { error: 'It has saved interviews: mark it Descartado instead of deleting it' });
        for (const l of up) {
          if (!Number.isInteger(l.id)) return send(res, 400, { error: 'id' });
          await db('insert into leads (id, data) values ($1, $2) on conflict (id) do update set data = leads.data || excluded.data, updated_at = now()', [l.id, JSON.stringify(l)]);
          await record(who, l.id, l);
        }
        for (const id of del) { await db('delete from leads where id = $1', [id]); await record(who, id, { deleted: true }); }
        return send(res, 200, { ok: true });
      }
    }

    // Validation: owner and agent write from the screen (the agent cannot remove links); the key only reads.
    if (p === '/api/validation') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'no permission' });
      const body = m === 'POST' ? await read(req) : null;
      if (limited && body?.remove) return send(res, 403, { error: 'no permission to delete' });
      return validation.handle(db, m, body, (c, b) => send(res, c, b));
    }

    // Module records: only the owner writes; sensitive data is only read by the owner. Full export for the owner only.
    if (p === '/api/records') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'no permission' });
      return records.handle(db, owner || agent ? 'pantalla' : 'otro', m, m === 'POST' ? await read(req) : null, (c, b) => send(res, c, b));
    }
    if (p === '/api/ical' && m === 'GET') {
      if (!owner && !agent) return send(res, 403, { error: 'no permission' });
      return send(res, 200, { cals: await records.icalEvents(db, new URL(req.url, 'http://x').searchParams.get('tz') || 'UTC') });
    }
    if (p === '/api/export' && m === 'GET') {
      if (!owner && !agent) return send(res, 403, { error: 'no permission' });
      const rows = async q => { try { return await db(q); } catch (e) { if (e.code === '42P01') return []; throw e; } };
      const out = { exportedAt: new Date().toISOString(), leads: (await rows('select data from leads order by id')).map(r => r.data), interviews: (await rows('select uid, lead_id, data from interviews order by created_at')), records: (await rows("select uid, kind, data from records where kind <> 'secret' order by created_at")) };
      return send(res, 200, out, 'application/json', { 'Content-Disposition': 'attachment; filename="founder-crm-export.json"' });
    }

    // Interviews: owner and agent write from the screen; the key only reads; no deleting.
    const dl = /^\/api\/(deals|accelerators)(?:\/([a-z0-9-]{4,40}))?$/.exec(p);
    if (dl) { // sales opportunities and accelerators: agent key only (the owner uses the screen)
      if (!agent) return send(res, user ? 403 : 401, { error: user ? 'no permission' : 'unauthorized' });
      return (dl[1] === 'deals' ? deals : accels).handle(db, record, aw, m, dl[2], url.searchParams, ['POST', 'PATCH'].includes(m) ? await read(req) : null, (c, b) => send(res, c, b));
    }
    const di = /^\/api\/interviews\/([a-z0-9-]{8,40})$/.exec(p);
    if (di && m === 'DELETE') { // delete an unreviewed interview: owner or agent key
      if (!owner && !agent) return send(res, user ? 403 : 401, { error: user ? 'no permission' : 'unauthorized' });
      const r = await interviews.remove(db, di[1]);
      if (r.code === 200) await record(agent ? aw : who, r.body.lead, { interview_deleted: di[1] });
      return send(res, r.code, r.body);
    }
    if (p === '/api/interviews') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'no permission' });
      return interviews.handle(db, user ? who : 'agente', m, m === 'POST' ? await read(req) : null, (c, b) => send(res, c, b), !user && req.headers['x-via'] === 'mcp');
    }

    // Agent API: read and update. No deleting, creating or sending.
    const one = /^\/api\/leads\/([^/]+)$/.exec(p);
    if (p === '/api/leads' || p === '/api/meetings' || one) {
      if (!agent && !user) return send(res, 401, { error: 'unauthorized' });
      if (p === '/api/meetings' && m !== 'POST') return send(res, 405, { error: 'method not allowed' });
      const key = one && decodeURIComponent(one[1]);
      const where = k => /^\d{1,9}$/.test(k) ? 'id = $1::int' : "data->>'ext' = $1";
      if (m === 'GET' && one) {
        const [r] = await db(`select data, updated_at from leads where ${where(key)}`, [key]);
        return r ? send(res, 200, { ...r.data, updated_at: r.updated_at }) : send(res, 404, { error: 'not found' });
      }
      if (m === 'GET') {
        const q = url.searchParams, f = (q.get('q') || '').toLowerCase(), crm = q.get('crm'), st = q.get('status');
        const limit = Math.min(+q.get('limit') || 50, 500), offset = Math.max(+q.get('offset') || 0, 0);
        const all = (await db('select data from leads order by id')).map(r => r.data).filter(l =>
          (!crm || l.crm === crm) && (!st || l.status === st) &&
          (!f || [l.name, l.company, l.email, l.ext].join(' ').toLowerCase().includes(f)));
        return send(res, 200, { total: all.length, leads: all.slice(offset, offset + limit) });
      }
      if (m === 'PATCH' && one) {
        const body = await read(req);
        if (!body || typeof body !== 'object') return send(res, 400, { error: 'JSON body required' });
        const bad = Object.keys(body).filter(k => !FIELDS.includes(k) || typeof body[k] !== 'string' || body[k].length > (k === 'transcript' ? 300000 : 20000));
        if (bad.length || !Object.keys(body).length) return send(res, 400, { error: 'invalid fields', fields: bad, allowed: FIELDS });
        if ('status' in body && !STATUS.includes(body.status)) return send(res, 400, { error: 'invalid status', allowed: STATUS });
        if ('crm' in body && !CRM.includes(body.crm)) return send(res, 400, { error: 'invalid crm', allowed: CRM });
        for (const k of ['next', 'contacted']) if (body[k] && !/^\d{4}-\d{2}-\d{2}$/.test(body[k])) return send(res, 400, { error: `${k} must be YYYY-MM-DD` });
        const [r] = await db(`update leads set data = data || $2::jsonb, updated_at = now() where ${where(key)} returning id, data`, [key, JSON.stringify(body)]);
        if (!r) return send(res, 404, { error: 'not found' });
        await record(agent ? aw : who, r.id, body);
        return send(res, 200, r.data);
      }
      if (m === 'DELETE' && one) { // delete a contact: owner or agent key; with saved interviews, they are deleted first (reviewed ones cannot be)
        if (!owner && !agent) return send(res, user ? 403 : 401, { error: user ? 'no permission' : 'unauthorized' });
        const [r] = await db(`select id from leads where ${where(key)}`, [key]);
        if (!r) return send(res, 404, { error: 'not found' });
        if (await interviews.has(db, r.id)) return send(res, 409, { error: 'It has saved interviews: delete them first (reviewed ones cannot be deleted)' });
        await db('delete from leads where id = $1', [r.id]);
        await record(agent ? aw : who, r.id, { deleted: true });
        return send(res, 200, { ok: true });
      }
      if (m === 'POST' && p === '/api/meetings') { // meeting linked to a contact: it appears in the calendar and on the record
        if (limited) return send(res, 403, { error: 'no permission' });
        return records.upsertMeeting(db, await read(req), (c, b) => send(res, c, b));
      }
      if (m === 'POST' && p === '/api/leads') { // create (owner or API key; not the screen agent)
        if (limited) return send(res, 403, { error: 'no permission' });
        const body = await read(req);
        const NEW = ['name', 'company', 'country', 'role', 'what', 'email', 'phone', 'linkedin', 'web', 'crm', 'status', 'next', 'notes', 'brief', 'brief_src', 'summary', 'pains'];
        if (!body || typeof body !== 'object') return send(res, 400, { error: 'JSON body required' });
        const bad = Object.keys(body).filter(k => !NEW.includes(k) || typeof body[k] !== 'string' || body[k].length > 20000);
        if (bad.length || !String(body.name || '').trim()) return send(res, 400, { error: 'name required; invalid fields', fields: bad, allowed: NEW });
        if (body.status && !STATUS.includes(body.status)) return send(res, 400, { error: 'invalid status', allowed: STATUS });
        if (body.crm && !CRM.includes(body.crm)) return send(res, 400, { error: 'invalid crm', allowed: CRM });
        if (body.next && !/^\d{4}-\d{2}-\d{2}$/.test(body.next)) return send(res, 400, { error: 'next must be YYYY-MM-DD' });
        const rows = (await db('select data from leads order by id')).map(r => r.data), n = v => String(v || '').trim().toLowerCase();
        const dup = rows.find(l => (n(body.email) && n(l.email).split(/[,;\s]+/).includes(n(body.email))) || (n(body.linkedin) && n(l.linkedin) === n(body.linkedin)));
        if (dup) return send(res, 409, { error: 'a contact with that email or LinkedIn already exists', id: dup.id, name: dup.name });
        const l = { id: Math.max(0, ...rows.map(x => x.id)) + 1, src: 'Agente', prio: 5, role: '', company: '', what: '', linkedin: '', email: '', phone: '', web: '', msg: '', crm: 'Interviews', status: 'Nuevo', ...body, name: body.name.trim() };
        await db('insert into leads (id, data) values ($1, $2)', [l.id, JSON.stringify(l)]);
        await record(agent ? aw : who, l.id, { created: true });
        return send(res, 201, l);
      }
      return send(res, 405, { error: 'method not allowed' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('error', req.method, e.code || e.name); // no data in the logs
    send(res, 500, { error: 'server error' });
  }
};

// ---- Multi-user mode (MULTIUSER=1): anyone creates an account; each account has its own data. No MCP or public surveys. ----
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shell = (res, code, body, extra) => send(res, code, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Early Stage Founder CRM</title><link rel="icon" type="image/svg+xml" href="/icon.svg">
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;font:15px system-ui;color:#12141c"><main style="width:min(320px,90vw);display:grid;gap:12px"><div style="display:flex;align-items:center;gap:10px"><img src="/icon.svg" width="36" height="36" alt="" style="border-radius:9px"><b style="font:700 22px system-ui">Founder CRM</b></div>${body}</main><script src="/i18n-en.js"></script><script src="/i18n-es.js"></script><script src="/i18n.js"></script>`, 'text/html; charset=utf-8', extra);
const inp = 'padding:10px;border:1px solid #d5d9e6;border-radius:10px;font:inherit';
const btn = 'padding:10px;border:1px solid #12141c;background:#12141c;color:#fff;border-radius:999px;cursor:pointer;font:inherit';
const authPage = (res, code, msg = '', mode = 'login') => shell(res, code, `<p style="margin:0;color:#656b7c">CRM gratuito y de código abierto para fundadores. Tus datos son solo tuyos.</p>
<form method="post" action="/${mode}" style="display:grid;gap:10px"><b>${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</b>
<input name="email" type="email" placeholder="Correo" autocomplete="email" required style="${inp}"><input name="password" type="password" placeholder="Contraseña${mode === 'signup' ? ' (mínimo 8 characters)' : ''}" minlength="${mode === 'signup' ? 8 : 1}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required style="${inp}">
<button style="${btn}">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button><div style="color:#b91c1c">${esc(msg)}</div></form>
<a href="/${mode === 'login' ? 'signup' : 'login'}" style="color:#12141c">${mode === 'login' ? '¿No tienes cuenta? Crear una' : '¿Ya tienes cuenta? Entrar'}</a>
<small style="color:#656b7c">No hay recuperación de contraseña: guárdala.</small>`);
const cookieOf = (req, v, age = 2592000) => ({ 'Set-Cookie': `m=${v}; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=${age}` });
const keyPage = (res, req, key, cookie, title) => shell(res, 200, `<b>${title}</b><p style="margin:0">Esta es la llave de API de tu cuenta, para scripts y agentes de IA.</p><p style="margin:0">No se vuelve a mostrar. Si la pierdes, genera otra en tu cuenta.</p><code style="word-break:break-all;background:#fff;padding:10px;border-radius:10px">${key}</code><a href="/" style="${btn};text-align:center;text-decoration:none">Entrar al CRM</a>`, cookie ? cookieOf(req, cookie) : {});

async function multi(req, res) {
  try {
    const p = new URL(req.url, 'http://x').pathname, m = req.method;
    if (!process.env.SESSION_SECRET || !process.env.DATABASE_URL && process.env.VERCEL) return shell(res, 503, '<b>Instancia sin configurar</b><p style="margin:0">Faltan SESSION_SECRET o DATABASE_URL en las variables de entorno.</p>');
    if (p.startsWith('/s/') || p === '/api/survey-response') return send(res, 404, { error: 'Not available in multi-user mode' });
    if (p === '/signup' || p === '/login') {
      if (m === 'GET') return authPage(res, 200, '', p.slice(1));
      const { email, password } = await read(req) || {};
      if (p === '/login') { const r = await accounts.login(email, password); if (!r) { await new Promise(r => setTimeout(r, 800)); return authPage(res, 401, 'Incorrect email or password.'); } return send(res, 303, '', 'text/plain', { Location: '/', ...cookieOf(req, r.cookie) }); }
      const r = await accounts.signup(email, password); if (r.error) return authPage(res, 400, r.error, 'signup');
      return keyPage(res, req, r.key, r.cookie, 'Cuenta creada');
    }
    if (p === '/logout' && m === 'POST') return send(res, 303, '', 'text/plain', { Location: '/', ...cookieOf(req, '', 0) });
    if (p === '/mcp' || p.startsWith('/oauth/') || p.startsWith('/.well-known/')) return core(req, res);   // MCP brings its own OAuth and enters the account through the token
    const a = await accounts.resolve(req);
    if (!a) return p === '/' || p === '/account' ? authPage(res, 200, '', 'signup') : send(res, 401, { error: 'login' });
    if (p === '/account') {
      if (a.via !== 'cookie') return send(res, 403, { error: 'Only from the screen' });
      if (m === 'POST') return keyPage(res, req, await accounts.rotateKey(a.id), null, 'New key generated (the previous one stopped working)');
      return shell(res, 200, `<p style="margin:0">Cuenta #${a.id}</p><form method="post" action="/account"><button style="${btn}">Generar nueva llave de API</button></form><a href="/" style="color:#12141c">← Volver al CRM</a>`);
    }
    const schema = await accounts.ensure(a.id);
    return query.als.run({ schema, via: a.via }, () => core(req, res));
  } catch (e) { console.error(e); return send(res, 500, { error: 'server error' }); }
}
module.exports = (req, res) => process.env.MULTIUSER === '1' ? multi(req, res) : core(req, res);
