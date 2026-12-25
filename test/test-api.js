// Prueba local del servidor con una base falsa: node test.js
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const ev = new Map();
const rows = new Map([[1, { id: 1, ext: 'x1', name: 'Prueba', status: 'Nuevo', crm: 'Candidatos' }]]);
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  const find = k => [...rows.values()].find(r => r.id === +k || r.ext === k);
  if (q.startsWith('select data, updated_at')) return find(p[0]) ? [{ data: find(p[0]) }] : [];
  if (q.startsWith('select id') && !q.includes(' where')) return [...rows.values()].map(r => ({ id: r.id }));
  if (q.startsWith('delete')) { assert(rows.delete(p[0])); return []; }
  if (q.startsWith('select data')) return [...rows.values()].map(data => ({ data }));
  if (q.startsWith('update')) { const r = find(p[0]); return r ? [{ id: r.id, data: Object.assign(r, JSON.parse(p[1])) }] : []; }
  if (q.startsWith('create table')) return [];
  if (q.startsWith('select uid, data from records where kind')) return [...ev.values()];
  if (q.startsWith('insert into records')) { const u = p[0], d = JSON.parse(p[2]); ev.set(u, { uid: u, data: { ...(ev.get(u)?.data || {}), ...d } }); return []; }
  if (q.startsWith('select id from leads where')) return rows.has(p[0]) ? [{ id: p[0] }] : [];
  if (q.startsWith('insert into leads')) { const l = JSON.parse(p[1]); if (q.includes('on conflict')) { rows.set(l.id, { ...rows.get(l.id), ...l }); return []; } assert(!rows.has(l.id)); rows.set(l.id, l); return []; }
  return [];
} }) };
process.env.DATABASE_URL = 'mock://test'; process.env.CRM_PASSWORD = 'local-test-password'; process.env.CRM_API_KEY = 'local-test-key'; process.env.CRM_AGENT_PASSWORD = 'local-agent-password';
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => {
  let code, out, hd;
  await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } });
  return { code, out, hd };
};
(async () => {
  const key = { authorization: 'Bearer local-test-key' };
  assert.equal((await call('GET', '/api/leads')).code, 401);
  assert.equal((await call('GET', '/api/leads', { authorization: 'Bearer nope' })).code, 401);
  assert.equal((await call('GET', '/api/state', key)).code, 401);           // la llave no abre la pantalla
  assert.equal(JSON.parse((await call('GET', '/api/leads/x1', key)).out).name, 'Prueba');
  assert.equal((await call('PATCH', '/api/leads/x1', key, { status: 'Agendado' })).code, 200);
  assert.equal(rows.get(1).status, 'Agendado');
  assert.equal((await call('PATCH', '/api/leads/x1', key, { country: 'Colombia' })).code, 200);   // país de la empresa
  assert.equal((await call('PATCH', '/api/leads/x1', key, { name: 'otro' })).code, 400);
  assert.equal((await call('PATCH', '/api/leads/x1', key, { status: 'Borrado' })).code, 400);
  assert.equal((await call('DELETE', '/api/leads/x1', {})).code, 401);
  assert.equal((await call('POST', '/login', {}, { password: 'mal' })).code, 401);
  const ok = await call('POST', '/login', {}, { password: 'local-test-password' });
  const cookie = { cookie: ok.hd['Set-Cookie'].split(';')[0] };
  assert.equal((await call('GET', '/api/state', cookie)).code, 200);
  const a = await call('POST', '/login', {}, { password: 'local-agent-password' });
  const bot = { cookie: a.hd['Set-Cookie'].split(';')[0] };
  assert.equal((await call('GET', '/api/state', bot)).code, 200);
  assert.equal((await call('PATCH', '/api/state', bot, { up: [{ id: 1, status: 'Contactado' }] })).code, 200);
  assert.equal((await call('PATCH', '/api/state', bot, { del: [1] })).code, 403);
  assert.equal((await call('PATCH', '/api/state', bot, { up: [{ id: 2, status: 'Nuevo' }] })).code, 403);
  assert.equal((await call('PATCH', '/api/state', bot, { up: [{ id: 1, name: 'x' }] })).code, 403);
  assert(rows.has(1));
  assert.equal((await call('PATCH', '/api/state', cookie, { del: [1] })).code, 200);
  const out = await call('POST', '/logout', cookie);
  assert.equal(out.code, 303); assert.equal(out.hd.Location, '/'); assert(out.hd['Set-Cookie'].includes('Max-Age=0'));
  rows.set(1, { id: 1, ext: 'x1', status: 'Entrevistado' });
  assert.equal((await call('PATCH', '/api/leads/x1', key, { transcript: 'a'.repeat(100000) })).code, 200);
  assert.equal((await call('PATCH', '/api/leads/x1', key, { notes: 'a'.repeat(20001) })).code, 400);
  // alta de contactos por API
  const mk = b => call('POST', '/api/leads', key, b);
  const c1 = await mk({ name: ' Ana Prueba ', email: 'Ana@Prueba.example', crm: 'Interviews', status: 'Agendado' });
  assert.equal(c1.code, 201); const n1 = JSON.parse(c1.out); assert.equal(n1.id, 2); assert.equal(n1.name, 'Ana Prueba'); assert.equal(n1.crm, 'Interviews'); assert.equal(n1.src, 'Agente'); assert.equal(rows.get(2).status, 'Agendado');
  const d1 = await mk({ name: 'Otra', email: 'ana@prueba.example' }); assert.equal(d1.code, 409); assert.equal(JSON.parse(d1.out).id, 2); // mismo correo
  assert.equal((await mk({ name: 'X', linkedin: 'https://l/x' })).code, 201); assert.equal((await mk({ name: 'Y', linkedin: 'HTTPS://l/x' })).code, 409);
  assert.equal((await mk({ email: 'a@b.example' })).code, 400);                 // sin nombre
  assert.equal((await mk({ name: 'Z', status: 'Raro' })).code, 400);
  assert.equal((await mk({ name: 'Z', id: 99 })).code, 400);                    // no elige su id
  assert.equal((await call('POST', '/api/leads', {}, { name: 'Z' })).code, 401); // sin llave
  assert.equal((await call('POST', '/api/leads', bot, { name: 'Z' })).code, 403); // el agente de pantalla no usa esta ruta
  assert.equal(rows.size, 3);
  // reuniones vinculadas (agente)
  const mt = b => call('POST', '/api/meetings', key, b), M = { lead: 2, title: "Let's talk! (Ana)", date: '2026-12-20', start: '10:00', notes: 'nota del agente' };
  const m1 = await mt(M); assert.equal(m1.code, 201); const u1 = JSON.parse(m1.out).uid; assert(/^mtg-/.test(u1)); assert.equal(ev.get(u1).data.contact, 2); assert.equal(ev.get(u1).data.tipo, 'Entrevista de discovery');
  const m2 = await mt({ ...M, place: 'Zoom' }); assert.equal(m2.code, 200); assert.equal(JSON.parse(m2.out).uid, u1); assert.equal(ev.size, 1); assert.equal(ev.get(u1).data.place, 'Zoom'); // misma reunión: no duplica
  ev.get(u1).data.notes = 'nota de la persona dueña'; await mt({ ...M, notes: 'otra del agente' }); assert.equal(ev.get(u1).data.notes, 'nota de la persona dueña'); // no pisa notas
  assert.equal((await mt({ ...M, lead: 999 })).code, 404);                       // contacto inexistente
  assert.equal((await mt({ ...M, lead: '2' })).code, 400); assert.equal((await mt({ ...M, date: '20-12-2026' })).code, 400); assert.equal((await mt({ ...M, start: '25:00' })).code, 400); assert.equal((await mt({ lead: 2, date: '2026-12-20' })).code, 400);
  assert.equal((await call('GET', '/api/meetings', key)).code, 405); assert.equal((await call('POST', '/api/meetings', {}, M)).code, 401); assert.equal((await call('POST', '/api/meetings', bot, M)).code, 403);
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
