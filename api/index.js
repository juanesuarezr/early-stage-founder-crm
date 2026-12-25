// CRM en Vercel: login por cookie para la pantalla, llave Bearer (solo leer/actualizar) para el agente.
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
// Dos accesos de pantalla: la persona dueña, y el agente (ver y actualizar; sin borrar ni crear).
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
<button style="padding:10px;border:1px solid #12141c;background:#3f4ed8;color:#fff;border-radius:999px;cursor:pointer">Entrar</button><div style="color:#b91c1c">${msg}</div></form>`, 'text/html; charset=utf-8');

const record = (who, id, changes) => db('insert into log (who, lead_id, changes) values ($1, $2, $3)', [who, id, JSON.stringify('transcript' in changes ? { ...changes, transcript: `${changes.transcript.length} caracteres` } : changes)]);

// Para el MCP con permiso de edición: llama a los mismos endpoints que el agente (mismas reglas, validaciones y registro).
const internal = req => (method, path, body) => new Promise((resolve, reject) => {   // llama a la propia API con la llave (o, en multiusuario, dentro de la cuenta actual)
  let code; const st = query.als.getStore(), go = () => core({ method, url: path, headers: { authorization: 'Bearer ' + process.env.CRM_API_KEY, host: req.headers.host, 'x-via': 'mcp' }, body }, { writeHead: c => { code = c; }, end: b => { try { resolve({ code, body: b ? JSON.parse(b) : null }); } catch (e) { reject(e); } } });
  (st ? query.als.run({ ...st, via: 'key' }, go) : go()).catch(reject); });

const core = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method;
    if (m === 'GET' && p === '/' && process.env.MULTIUSER !== '1' && (!process.env.CRM_PASSWORD || !process.env.DATABASE_URL && process.env.VERCEL)) return send(res, 503, '<!doctype html><meta charset=utf-8><title>Early Stage Founder CRM</title><body style="font:15px system-ui;max-width:520px;margin:12vh auto;padding:0 20px;color:#12141c"><h1 style="font-size:22px">Instancia sin configurar</h1><p>Define estas variables de entorno en tu hosting y vuelve a desplegar:</p><ul><li><code>CRM_PASSWORD</code>: tu contraseña</li><li><code>CRM_API_KEY</code>: llave para scripts y agentes (cadena larga aleatoria)</li><li><code>DATABASE_URL</code>: base Postgres (por ejemplo Neon)</li></ul><p>Para usarlo sin hosting: <code>npm start</code> en local. Guía: README del proyecto.</p>', 'text/html; charset=utf-8');
    if (p === '/login' && m === 'POST') {
      const { password } = await read(req) || {};
      const value = same(password, process.env.CRM_PASSWORD) ? session(process.env.CRM_PASSWORD) : same(password, process.env.CRM_AGENT_PASSWORD) ? agentSession() : null;
      if (!value) { await new Promise(r => setTimeout(r, 800)); return login(res, 401, 'Contraseña incorrecta'); }
      return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `s=${value}; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=2592000` });
    }
    if (p === '/logout' && m === 'POST') return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `s=; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=0` });
    // MCP de solo lectura para ChatGPT: su propia autenticación (OAuth, alcance crm:read); no usa la cookie ni la llave del agente.
    if (p === '/mcp' || p.startsWith('/oauth/') || /^\/\.well-known\/(oauth-|openid-configuration)/.test(p)) return mcp.handle(db, req, m, p, m === 'POST' ? await read(req) : null, (c, b, t, x) => send(res, c, b, t, x), { STATUS, CRM, api: internal(req), ...(process.env.MULTIUSER === '1' && { login: accounts.login, scope: accounts.scope }) });
    const acct = query.als.getStore()?.via;   // modo multiusuario: ya autenticado por multi() ('cookie' | 'key')
    const cookie = /(?:^|;\s*)s=([0-9a-f]{64})/.exec(req.headers.cookie || '')?.[1];
    const owner = acct ? acct === 'cookie' : !!process.env.CRM_PASSWORD && !!cookie && same(cookie, session(process.env.CRM_PASSWORD));
    const limited = !acct && !owner && !!process.env.CRM_AGENT_PASSWORD && !!cookie && same(cookie, agentSession());
    const user = owner || limited, who = limited ? 'agente-pantalla' : 'pantalla';
    const agent = acct ? acct === 'key' : same((req.headers.authorization || '').replace(/^Bearer /, ''), process.env.CRM_API_KEY);
    const aw = req.headers['x-via'] === 'mcp' ? 'agente-mcp' : 'agente';   // quién escribe en el registro: el agente por la API o Claude/ChatGPT por el MCP

    // Encuesta pública: sin sesión, solo lo que la propia encuesta publica.
    const pub = /^\/s\/([a-z0-9-]{4,40})$/.exec(p);
    if (pub && m === 'GET') return records.publicGet(db, pub[1], (c, b, t) => send(res, c, b, t));
    if (p === '/api/survey-response' && m === 'POST') return records.publicPost(db, await read(req), crypto.randomUUID(), (c, b) => send(res, c, b));
    if (p.startsWith('/api/copilot/')) return owner ? copilot.handle(db, { STATUS, CRM, api: internal(req) }, m, p, m === 'GET' ? null : await read(req), (c, b) => send(res, c, b), new Date().toISOString().slice(0, 10)) : send(res, 401, { error: 'login' });
    if (p === '/api/me') return user ? send(res, 200, { role: owner ? 'owner' : 'agent' }) : send(res, 401, { error: 'login' });

    if (p === '/' && m === 'GET') return user ? send(res, 200, fs.readFileSync(path.join(process.cwd(), 'ui/app.html')), 'text/html; charset=utf-8') : login(res, 200);

    // Vincular una respuesta de encuesta a un contacto: solo la llave del agente, solo {contact}, nunca cambia ni pisa otro vínculo.
    const sr = /^\/api\/survey-responses\/([^/]+)\/contact$/.exec(p);
    if (sr) {
      if (!agent) return send(res, user ? 403 : 401, { error: user ? 'sin permiso' : 'unauthorized' });
      if (m !== 'PATCH') return send(res, 405, { error: 'método' });
      const b = await read(req), uid = decodeURIComponent(sr[1]);
      if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).join() !== 'contact' || !Number.isSafeInteger(b.contact)) return send(res, 400, { error: 'Solo se acepta {"contact": id numérico}' });
      const [r] = await db('select uid, kind, data from records where uid = $1', [uid]);
      if (!r || r.kind !== 'resp') return send(res, 404, { error: 'La respuesta no existe' });
      if (!(await db('select data from leads where id = $1', [b.contact])).length) return send(res, 404, { error: 'El contacto no existe' });
      // la condición va en el UPDATE: dos llamadas a la vez no pueden vincular a dos contactos distintos
      const up = await db("update records set data = data || $2::jsonb, updated_at = now() where uid = $1 and kind = 'resp' and coalesce(data->>'contact', '') in ('', $3) returning uid", [uid, JSON.stringify({ contact: b.contact }), String(b.contact)]);
      if (!up.length) return send(res, 409, { error: 'La respuesta ya está vinculada a otro contacto' });
      return send(res, 200, { ok: true, uid, contact: b.contact });
    }

    // Pantalla: solo con sesión.
    // shortcut: trae las transcripciones con la lista; separarlas si la respuesta se acerca a 4.5 MB (límite de Vercel).
    if (p === '/api/state') {
      if (!user) return send(res, 401, { error: 'login' });
      if (m === 'GET') { return send(res, 200, { leads: (await db('select data from leads order by id')).map(r => r.data), log: {} }); }
      if (m === 'PATCH') {
        const { up = [], del = [] } = await read(req) || {};
        if (limited) {
          if (del.length) return send(res, 403, { error: 'sin permiso para borrar' });
          const have = new Set((await db('select id from leads')).map(r => r.id));
          if (up.some(l => !have.has(l.id) || Object.keys(l).some(k => k !== 'id' && !FIELDS.includes(k)))) return send(res, 403, { error: 'sin permiso' });
        }
        for (const id of del) if (await interviews.has(db, id)) return send(res, 409, { error: 'Tiene entrevistas guardadas: márcalo Descartado en vez de eliminarlo' });
        for (const l of up) {
          if (!Number.isInteger(l.id)) return send(res, 400, { error: 'id' });
          await db('insert into leads (id, data) values ($1, $2) on conflict (id) do update set data = leads.data || excluded.data, updated_at = now()', [l.id, JSON.stringify(l)]);
          await record(who, l.id, l);
        }
        for (const id of del) { await db('delete from leads where id = $1', [id]); await record(who, id, { deleted: true }); }
        return send(res, 200, { ok: true });
      }
    }

    // Validación: dueño y agente escriben desde la pantalla (el agente no quita vínculos); la llave solo lee.
    if (p === '/api/validation') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'sin permiso' });
      const body = m === 'POST' ? await read(req) : null;
      if (limited && body?.remove) return send(res, 403, { error: 'sin permiso para borrar' });
      return validation.handle(db, m, body, (c, b) => send(res, c, b));
    }

    // Registros de módulos: solo la persona dueña escribe; lo sensible solo lo lee la persona dueña. Exportación completa solo para la persona dueña.
    if (p === '/api/records') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'sin permiso' });
      return records.handle(db, owner || agent ? 'pantalla' : 'otro', m, m === 'POST' ? await read(req) : null, (c, b) => send(res, c, b));
    }
    if (p === '/api/ical' && m === 'GET') {
      if (!owner && !agent) return send(res, 403, { error: 'sin permiso' });
      return send(res, 200, { cals: await records.icalEvents(db, new URL(req.url, 'http://x').searchParams.get('tz') || 'UTC') });
    }
    if (p === '/api/export' && m === 'GET') {
      if (!owner && !agent) return send(res, 403, { error: 'sin permiso' });
      const rows = async q => { try { return await db(q); } catch (e) { if (e.code === '42P01') return []; throw e; } };
      const out = { exportedAt: new Date().toISOString(), leads: (await rows('select data from leads order by id')).map(r => r.data), interviews: (await rows('select uid, lead_id, data from interviews order by created_at')), records: (await rows("select uid, kind, data from records where kind <> 'secret' order by created_at")) };
      return send(res, 200, out, 'application/json', { 'Content-Disposition': 'attachment; filename="founder-crm-export.json"' });
    }

    // Entrevistas: dueño y agente escriben desde la pantalla; la llave solo lee; no hay borrar.
    const dl = /^\/api\/(deals|accelerators)(?:\/([a-z0-9-]{4,40}))?$/.exec(p);
    if (dl) { // oportunidades comerciales y aceleradoras: solo la llave del agente (la persona dueña usa la pantalla)
      if (!agent) return send(res, user ? 403 : 401, { error: user ? 'sin permiso' : 'unauthorized' });
      return (dl[1] === 'deals' ? deals : accels).handle(db, record, aw, m, dl[2], url.searchParams, ['POST', 'PATCH'].includes(m) ? await read(req) : null, (c, b) => send(res, c, b));
    }
    const di = /^\/api\/interviews\/([a-z0-9-]{8,40})$/.exec(p);
    if (di && m === 'DELETE') { // borrar una entrevista no revisada: dueño o llave de agente
      if (!owner && !agent) return send(res, user ? 403 : 401, { error: user ? 'sin permiso' : 'unauthorized' });
      const r = await interviews.remove(db, di[1]);
      if (r.code === 200) await record(agent ? aw : who, r.body.lead, { interview_deleted: di[1] });
      return send(res, r.code, r.body);
    }
    if (p === '/api/interviews') {
      if (!user && !agent) return send(res, 401, { error: 'unauthorized' });
      if (m !== 'GET' && !((user || agent) && m === 'POST')) return send(res, 403, { error: 'sin permiso' });
      return interviews.handle(db, user ? who : 'agente', m, m === 'POST' ? await read(req) : null, (c, b) => send(res, c, b), !user && req.headers['x-via'] === 'mcp');
    }

    // API del agente: leer y actualizar. No hay borrar, crear ni enviar.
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
      if (m === 'DELETE' && one) { // borrar un contacto: dueño o llave de agente; con entrevistas guardadas, primero se borran (las revisadas no se pueden)
        if (!owner && !agent) return send(res, user ? 403 : 401, { error: user ? 'sin permiso' : 'unauthorized' });
        const [r] = await db(`select id from leads where ${where(key)}`, [key]);
        if (!r) return send(res, 404, { error: 'not found' });
        if (await interviews.has(db, r.id)) return send(res, 409, { error: 'Tiene entrevistas guardadas: bórralas antes (las revisadas no se borran)' });
        await db('delete from leads where id = $1', [r.id]);
        await record(agent ? aw : who, r.id, { deleted: true });
        return send(res, 200, { ok: true });
      }
      if (m === 'POST' && p === '/api/meetings') { // reunión vinculada a un contacto: aparece en el calendario y en la ficha
        if (limited) return send(res, 403, { error: 'sin permiso' });
        return records.upsertMeeting(db, await read(req), (c, b) => send(res, c, b));
      }
      if (m === 'POST' && p === '/api/leads') { // alta (dueña o llave de API; no el agente de pantalla)
        if (limited) return send(res, 403, { error: 'sin permiso' });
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
        if (dup) return send(res, 409, { error: 'ya existe un contacto con ese correo o LinkedIn', id: dup.id, name: dup.name });
        const l = { id: Math.max(0, ...rows.map(x => x.id)) + 1, src: 'Agente', prio: 5, role: '', company: '', what: '', linkedin: '', email: '', phone: '', web: '', msg: '', crm: 'Interviews', status: 'Nuevo', ...body, name: body.name.trim() };
        await db('insert into leads (id, data) values ($1, $2)', [l.id, JSON.stringify(l)]);
        await record(agent ? aw : who, l.id, { created: true });
        return send(res, 201, l);
      }
      return send(res, 405, { error: 'method not allowed' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('error', req.method, e.code || e.name); // sin datos en los logs
    send(res, 500, { error: 'server error' });
  }
};

// ---- Modo multiusuario (MULTIUSER=1): cualquiera crea su cuenta; cada cuenta tiene sus datos aparte. Sin MCP ni encuestas públicas. ----
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shell = (res, code, body, extra) => send(res, code, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Early Stage Founder CRM</title><link rel="icon" type="image/svg+xml" href="/icon.svg">
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;font:15px system-ui;color:#12141c"><main style="width:min(320px,90vw);display:grid;gap:12px"><div style="display:flex;align-items:center;gap:10px"><img src="/icon.svg" width="36" height="36" alt="" style="border-radius:9px"><b style="font:700 22px system-ui">Founder CRM</b></div>${body}</main>`, 'text/html; charset=utf-8', extra);
const inp = 'padding:10px;border:1px solid #d5d9e6;border-radius:10px;font:inherit';
const btn = 'padding:10px;border:1px solid #12141c;background:#12141c;color:#fff;border-radius:999px;cursor:pointer;font:inherit';
const authPage = (res, code, msg = '', mode = 'login') => shell(res, code, `<p style="margin:0;color:#656b7c">CRM gratuito y de código abierto para fundadores. Tus datos son solo tuyos.</p>
<form method="post" action="/${mode}" style="display:grid;gap:10px"><b>${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</b>
<input name="email" type="email" placeholder="Correo" autocomplete="email" required style="${inp}"><input name="password" type="password" placeholder="Contraseña${mode === 'signup' ? ' (mínimo 8 caracteres)' : ''}" minlength="${mode === 'signup' ? 8 : 1}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required style="${inp}">
<button style="${btn}">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button><div style="color:#b91c1c">${esc(msg)}</div></form>
<a href="/${mode === 'login' ? 'signup' : 'login'}" style="color:#12141c">${mode === 'login' ? '¿No tienes cuenta? Crear una' : '¿Ya tienes cuenta? Entrar'}</a>
<small style="color:#656b7c">No hay recuperación de contraseña: guárdala. Código: github.com/juanesuarezr/early-stage-founder-crm</small>`);
const cookieOf = (req, v, age = 2592000) => ({ 'Set-Cookie': `m=${v}; HttpOnly${secure(req)}; SameSite=Strict; Path=/; Max-Age=${age}` });
const keyPage = (res, req, key, cookie, title) => shell(res, 200, `<b>${title}</b><p style="margin:0">Esta es la llave de API de tu cuenta, para scripts y agentes de IA (<code>Authorization: Bearer …</code>). <b>No se vuelve a mostrar</b>; si la pierdes, genera otra en <a href="/account">tu cuenta</a>.</p><code style="word-break:break-all;background:#fff;padding:10px;border-radius:10px">${key}</code><a href="/" style="${btn};text-align:center;text-decoration:none">Entrar al CRM</a>`, cookie ? cookieOf(req, cookie) : {});

async function multi(req, res) {
  try {
    const p = new URL(req.url, 'http://x').pathname, m = req.method;
    if (!process.env.SESSION_SECRET || !process.env.DATABASE_URL && process.env.VERCEL) return shell(res, 503, '<b>Instancia sin configurar</b><p style="margin:0">Falta <code>SESSION_SECRET</code> o <code>DATABASE_URL</code> en las variables de entorno.</p>');
    if (p.startsWith('/s/') || p === '/api/survey-response') return send(res, 404, { error: 'No disponible en el modo multiusuario' });
    if (p === '/signup' || p === '/login') {
      if (m === 'GET') return authPage(res, 200, '', p.slice(1));
      const { email, password } = await read(req) || {};
      if (p === '/login') { const r = await accounts.login(email, password); if (!r) { await new Promise(r => setTimeout(r, 800)); return authPage(res, 401, 'Correo o contraseña incorrectos.'); } return send(res, 303, '', 'text/plain', { Location: '/', ...cookieOf(req, r.cookie) }); }
      const r = await accounts.signup(email, password); if (r.error) return authPage(res, 400, r.error, 'signup');
      return keyPage(res, req, r.key, r.cookie, 'Cuenta creada');
    }
    if (p === '/logout' && m === 'POST') return send(res, 303, '', 'text/plain', { Location: '/', ...cookieOf(req, '', 0) });
    if (p === '/mcp' || p.startsWith('/oauth/') || p.startsWith('/.well-known/')) return core(req, res);   // el MCP trae su propio OAuth y entra a la cuenta por el token
    const a = await accounts.resolve(req);
    if (!a) return p === '/' || p === '/account' ? authPage(res, 200, '', 'signup') : send(res, 401, { error: 'login' });
    if (p === '/account') {
      if (a.via !== 'cookie') return send(res, 403, { error: 'Solo desde la pantalla' });
      if (m === 'POST') return keyPage(res, req, await accounts.rotateKey(a.id), null, 'Nueva llave generada (la anterior dejó de servir)');
      return shell(res, 200, `<p style="margin:0">Cuenta #${a.id}</p><form method="post" action="/account"><button style="${btn}">Generar nueva llave de API</button></form><a href="/" style="color:#12141c">← Volver al CRM</a>`);
    }
    const schema = await accounts.ensure(a.id);
    return query.als.run({ schema, via: a.via }, () => core(req, res));
  } catch (e) { console.error(e); return send(res, 500, { error: 'server error' }); }
}
module.exports = (req, res) => process.env.MULTIUSER === '1' ? multi(req, res) : core(req, res);
