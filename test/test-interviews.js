// node test/test-interviews.js  (base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const leads = [{ id: 1, data: { id: 1, name: 'Ana Prueba', company: 'Acme', status: 'Entrevistado' } }], snapshot = JSON.stringify(leads);
const iv = new Map();
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (q.startsWith('select uid, lead_id, data from interviews where')) return iv.has(p[0]) ? [iv.get(p[0])] : [];
  if (q.startsWith('select uid, lead_id')) return [...iv.values()];
  if (q.startsWith('select data from leads where')) return leads.filter(l => l.id === p[0]);
  if (q.startsWith('select 1 from interviews')) return [...iv.values()].filter(r => r.lead_id === p[0]);
  if (q.startsWith('insert into interviews')) { const o = iv.get(p[0]); iv.set(p[0], { uid: p[0], lead_id: p[1], data: { ...o?.data, ...JSON.parse(p[2]) } }); }
  assert(!/^(update|delete|insert into) .*leads/.test(q), 'escritura en leads');
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, hd, json: () => JSON.parse(out) }; };
(async () => {
  const login = async password => ({ cookie: (await call('POST', '/login', {}, { password })).hd['Set-Cookie'].split(';')[0] });
  const own = await login('local-test-password'), bot = await login('local-agent-password'), key = { authorization: 'Bearer local-test-key' };
  const post = (data, who = own, uid = 'aaaaaaaa-1', lead = 1) => call('POST', '/api/interviews', who, { uid, lead, data });
  assert.equal((await call('GET', '/api/interviews')).code, 401);
  // La llave del agente (agente) ya escribe entrevistas, pero solo propone: nunca confirma ni pisa.
  assert.equal((await post({ notes: 'x', 'ag.insights': 'idea' }, key, 'agentiv-1')).code, 200);
  assert.equal(iv.get('agentiv-1').data.by, 'agente'); assert.equal(iv.get('agentiv-1').data.reviewed, '');
  assert.equal((await post({ 'q01.ps': '2', 'q01.pe': 'cita textual' }, key, 'agentiv-1')).code, 200);      // propone puntaje con evidencia
  assert.equal((await post({ 'q01.sc': '2' }, key, 'agentiv-1')).code, 403);                                 // no confirma
  assert.equal((await post({ 'q01.sc': '2' }, bot, 'agentiv-1')).code, 403);
  assert.equal((await post({ 'q01.ps': '5' }, key, 'agentiv-1')).code, 400);                                 // fuera de 0-3
  assert.equal((await post({ notes: 'otra cosa' }, { ...key, 'x-via': 'mcp' }, 'agentiv-1')).code, 409);    // vía MCP no pisa lo escrito
  assert.equal((await post({ notes: 'otra cosa' }, key, 'agentiv-1')).code, 200);                            // el agente sí pisa
  assert.equal((await post({ 'ag.insights': 'idea 2' }, key, 'agentiv-1')).code, 200);                      // lo suyo sí lo reescribe
  assert.equal((await post({ transcript: 'texto de la transcripción' }, key, 'agentiv-1')).code, 200);
  assert.equal((await post({ 'q01.sc': '3' }, own, 'agentiv-1')).code, 200);                                // la persona dueña confirma
  assert.equal((await post({ 'q02.a': 'x' }, key, 'agentiv-1')).code, 200);
  assert.equal((await post({ 'an.market': 'India', 'an.client': 'Startup', 'an.channel': 'Hoja de cálculo', 'an.barrier': 'Regulación y cumplimiento' }, key, 'agentiv-1')).code, 200);   // tabla de análisis
  assert.equal((await post({ summary: 'resumen', date: '2026-12-18', reviewed: '1' }, own, 'agentiv-1')).code, 200);
  assert.equal((await post({ 'q03.a': 'tarde' }, { ...key, 'x-via': 'mcp' }, 'agentiv-1')).code, 403);     // revisada: vía MCP no se toca
  assert.equal((await post({ notes: 'x' }, key, 'nolead-001', 999)).code, 400);                              // lead inexistente
  assert.equal((await post({ notes: 'borrador' })).code, 200);                       // borrador incompleto
  assert.equal(iv.get('aaaaaaaa-1').data.template, 'v2-10q');
  assert.equal((await post({ 'q01.a': 'respuesta' })).code, 200);                    // guardado parcial no pisa lo anterior
  assert.equal(iv.get('aaaaaaaa-1').data.notes, 'borrador');
  assert.equal((await post({ reviewed: '1' })).code, 400);                           // falta fecha y resumen
  assert.equal((await post({ date: '2026-01-02', summary: 's', transcript: 'original', reviewed: '1' }, bot)).code, 403);
  assert.equal((await post({ date: '2026-01-02', summary: 's', transcript: 'original', reviewed: '1' })).code, 200);
  assert.equal((await post({ transcript: 'editada' })).code, 200);
  assert.equal(iv.get('aaaaaaaa-1').data.transcript_original, 'original');
  assert.equal((await post({ transcript_original: 'x' })).code, 400);
  assert.equal((await post({ summary: 'del agente' }, bot)).code, 200);
  assert.equal(iv.get('aaaaaaaa-1').data.reviewed, '');                              // vuelve a pendiente
  assert.equal((await post({ notes: 'segunda' }, own, 'bbbbbbbb-2')).code, 200);     // varias por lead
  assert.equal((await post({ notes: 'x' }, own, 'cccccccc-3', 99)).code, 400);
  assert.equal((await call('GET', '/api/interviews', key)).json().rows.length, 3);   // dos de la persona dueña + la del agente
  assert.equal(JSON.stringify(leads), snapshot);
  assert.equal((await call('PATCH', '/api/state', own, { del: [1] })).code, 409);    // no se borra el historial
  console.log('entrevistas OK');
})().catch(e => { console.error(e); process.exit(1); });
