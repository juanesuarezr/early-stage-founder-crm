// node test/test-libre.js  (la llave del agente: borrar contactos/entrevistas no revisadas; base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const leads = new Map([[1, { id: 1, name: 'Ana Ficticia' }], [2, { id: 2, name: 'Bruno Ficticio' }], [3, { id: 3, name: 'Carla Ficticia' }]]), ivs = new Map(), logs = [];
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (q.startsWith('create table')) return [];
  if (q.startsWith('select id from leads where')) return leads.has(+p[0]) ? [{ id: +p[0] }] : [];
  if (q.startsWith('select 1 from interviews where lead_id')) return [...ivs.values()].some(i => i.lead_id === p[0]) ? [{}] : [];
  if (q.startsWith('select uid, lead_id, data from interviews where uid')) return ivs.has(p[0]) ? [ivs.get(p[0])] : [];
  if (q.startsWith('delete from interviews')) { ivs.delete(p[0]); return []; }
  if (q.startsWith('delete from leads')) { leads.delete(p[0]); return []; }
  if (q.startsWith('insert into log')) { logs.push(p); return []; }
  if (q.startsWith('select data from leads where')) return leads.has(p[0]) ? [{ data: leads.get(p[0]) }] : [];
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, out, hd }; };
(async () => {
  const cookie = async pw => ({ cookie: (await call('POST', '/login', {}, { password: pw })).hd['Set-Cookie'].split(';')[0] });
  const bot = await cookie('local-agent-password'), key = { authorization: 'Bearer local-test-key' };
  ivs.set('iv-abierta-1', { uid: 'iv-abierta-1', lead_id: 2, data: { notes: 'x' } }); ivs.set('iv-revisada1', { uid: 'iv-revisada1', lead_id: 3, data: { reviewed: 'Ana' } });
  // contactos
  assert.equal((await call('DELETE', '/api/leads/1', {})).code, 401);                    // sin credenciales
  assert.equal((await call('DELETE', '/api/leads/1', bot)).code, 403);                   // el agente de pantalla no borra
  assert.equal((await call('DELETE', '/api/leads/99', key)).code, 404);
  assert.equal((await call('DELETE', '/api/leads/2', key)).code, 409); assert(leads.has(2));   // con entrevistas: primero se borran
  assert.equal((await call('DELETE', '/api/leads/1', key)).code, 200); assert(!leads.has(1));
  // entrevistas
  assert.equal((await call('DELETE', '/api/interviews/iv-abierta-1', {})).code, 401);
  assert.equal((await call('DELETE', '/api/interviews/iv-abierta-1', bot)).code, 403);
  assert.equal((await call('DELETE', '/api/interviews/iv-nada-0001', key)).code, 404);
  assert.equal((await call('DELETE', '/api/interviews/iv-revisada1', key)).code, 409); assert(ivs.has('iv-revisada1'));   // las revisadas no se borran
  assert.equal((await call('DELETE', '/api/interviews/iv-abierta-1', key)).code, 200); assert(!ivs.has('iv-abierta-1'));
  assert.equal((await call('DELETE', '/api/leads/2', key)).code, 200);                   // ya sin entrevistas
  assert.equal((await call('DELETE', '/api/leads/3', key)).code, 409);                   // su entrevista revisada lo impide
  console.log('libre OK');
})().catch(e => { console.error(e); process.exit(1); });
