// node test/test-validacion.js  (base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const leads = [{ id: 1, data: { id: 1, name: 'Ana Prueba', status: 'Nuevo', crm: 'Interviews' } }], snapshot = JSON.stringify(leads);
let val = [], seq = 0; const writes = [];
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (!q.startsWith('select') && !q.startsWith('create')) writes.push(q);
  if (q.startsWith('select id, kind')) return structuredClone(val);
  if (q.startsWith('select id from leads')) return leads.map(l => ({ id: l.id }));
  if (q.startsWith('insert into validation')) { if (val.some(r => r.kind === p[0] && r.key === p[1])) return []; val.push({ id: ++seq, kind: p[0], key: p[1], data: JSON.parse(p[2]) }); return [{ id: seq }]; }
  if (q.startsWith('update validation set key')) { Object.assign(val.find(r => r.id === p[0]), { key: p[1], data: JSON.parse(p[2]) }); return [{ id: p[0] }]; }
  if (q.startsWith('update validation set data')) { val.filter(r => r.kind === 'hypothesis' && r.id !== p[0]).forEach(r => r.data.next = false); return []; }
  if (q.startsWith('delete from validation')) { val = val.filter(r => r.id !== p[0]); return []; }
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, hd, out, json: () => JSON.parse(out) }; };
(async () => {
  const login = async password => ({ cookie: (await call('POST', '/login', {}, { password })).hd['Set-Cookie'].split(';')[0] });
  const own = await login('local-test-password'), bot = await login('local-agent-password'), key = { authorization: 'Bearer local-test-key' };
  const post = (body, who = own) => call('POST', '/api/validation', who, body);
  const ev = { title: 'Foro', date: '2026-01-02', type: 'Investigación secundaria', strength: 2, summary: 's', contacts: [1] };
  // autenticación
  assert.equal((await call('GET', '/api/validation')).code, 401);
  assert.equal((await post({ kind: 'evidence', data: ev }, {})).code, 401);
  assert.equal((await post({ kind: 'evidence', data: { ...ev, title: 'De Dot' } }, bot)).code, 200);
  assert.equal((await post({ kind: 'evidence', data: { ...ev, title: 'De la llave' } }, key)).code, 200);   // la llave del agente también escribe
  assert.equal((await call('GET', '/api/validation', key)).code, 200);
  // creación, edición, validación de datos y deduplicación
  const e = (await post({ kind: 'evidence', data: ev })).json().id;
  assert.equal((await post({ kind: 'evidence', data: { ...ev, title: '  FORO ' } })).code, 409);
  assert.equal((await post({ kind: 'evidence', data: { ...ev, title: 'x', strength: 11 } })).code, 400);
  assert.equal((await post({ kind: 'evidence', data: { ...ev, title: 'x', contacts: [99] } })).code, 400);
  assert.equal((await post({ kind: 'evidence', id: e, data: { summary: 'nuevo' } })).code, 200);
  assert.equal((await post({ kind: 'signal', data: { evidence: e, author: 'A', observation: 'o', nature: 'Directa' } })).code, 400);
  const s = (await post({ kind: 'signal', data: { evidence: e, author: 'A', observation: 'o', nature: 'Secundaria' } })).json().id;
  assert.equal((await post({ kind: 'signal', data: { evidence: e, author: 'á', observation: 'O', nature: 'Secundaria' } })).code, 409);
  // vínculos y estado manual
  const hy = (await post({ kind: 'hypothesis', data: { title: 'H', next: true } })).json().id;
  const hy2 = (await post({ kind: 'hypothesis', data: { title: 'H2' } })).json().id;
  const l = (await post({ kind: 'link', data: { hypothesis: hy, signal: s, stance: 'apoya', why: 'w' } })).json().id;
  assert.equal((await post({ kind: 'link', data: { hypothesis: hy2, signal: s, stance: 'contradice', why: 'w' } })).code, 200);
  assert.equal((await post({ kind: 'link', data: { hypothesis: hy, signal: s, stance: 'apoya', why: 'w' } })).code, 409);
  assert.equal(val.find(r => r.id === hy).data.status, 'Sin validar');
  assert.equal((await post({ kind: 'hypothesis', id: hy, data: { status: 'Validada', criterion: 'c' } })).code, 400);
  const e2 = (await post({ kind: 'evidence', data: { ...ev, title: 'Entrevista', type: 'Entrevista de descubrimiento' } })).json().id;
  const d = (await post({ kind: 'signal', data: { evidence: e2, author: 'B', observation: 'p', nature: 'Directa' } })).json().id;
  const dl = (await post({ kind: 'link', data: { hypothesis: hy, signal: d, stance: 'apoya', why: 'w' } })).json().id;
  assert.equal((await post({ kind: 'hypothesis', id: hy, data: { status: 'Validada' } })).code, 400);      // sin criterio
  assert.equal((await post({ kind: 'hypothesis', id: hy, data: { status: 'Validada', criterion: 'c' } })).code, 200);
  assert.equal((await post({ kind: 'link', id: dl, remove: true })).code, 400);                              // dejaría Validada sin sustento
  assert.equal((await post({ kind: 'link', id: l, remove: true }, bot)).code, 403);
  assert.equal((await post({ kind: 'link', id: l, remove: true })).code, 200);
  assert.equal((await post({ kind: 'evidence', id: e, remove: true })).code, 403);
  // métricas: nada escribe en leads
  assert.equal(JSON.stringify(leads), snapshot);
  assert(writes.every(q => q.includes('validation')), 'escritura fuera de validation');
  console.log('validación OK');
})().catch(e => { console.error(e); process.exit(1); });
