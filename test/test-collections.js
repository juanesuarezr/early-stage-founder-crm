// node test/test-collections.js  (secciones propias: tipos de registro definidos por la persona; Postgres real en memoria)
const assert = require('assert'), path = require('path'), crypto = require('crypto');
Object.assign(process.env, { CRM_PASSWORD: 'pw-de-prueba-1', CRM_API_KEY: 'key-de-prueba', DATA_DIR: 'memory://' }); delete process.env.DATABASE_URL; delete process.env.MULTIUSER;
const h = require(path.join(__dirname, '..', 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out; await h({ method, url, headers, body }, { writeHead: c => { code = c; }, end: b => { out = String(b); } }); return { code, out }; };
const ck = { cookie: 's=' + crypto.createHmac('sha256', process.env.CRM_PASSWORD).update('session').digest('hex') }, key = { authorization: 'Bearer key-de-prueba' };
(async () => {
  const put = (uid, kind, data, hd = ck) => call('POST', '/api/records', hd, { uid, kind, data });
  assert.equal((await put('x-prueba-1', 'x-abc123', { name: 'Partner Uno', estado: 'Nuevo', f1: 'Alta' })).code, 200);
  assert.equal((await put('x-prueba-2', 'x-ab', { name: 'corto' })).code, 400);                 // el tipo debe ser x- + 3 a 10 characters
  assert.equal((await put('x-prueba-3', 'x-ABC123', { name: 'mayúsculas' })).code, 400);
  assert.equal((await put('x-prueba-4', 'secreto', { name: 'otro tipo' })).code, 400);
  assert.equal((await put('x-prueba-1', 'deal', { name: 'cambiar de tipo' })).code, 400);       // un registro no cambia de sección
  assert.equal((await put('x-prueba-5', 'x-abc123', { name: 'sin sesión' }, {})).code, 401);
  const rows = JSON.parse((await call('GET', '/api/records', ck)).out).rows.filter(r => r.kind === 'x-abc123');
  assert.deepEqual(rows.map(r => r.data.name), ['Partner Uno']);
  assert(JSON.parse((await call('GET', '/api/export', key)).out).records.some(r => r.kind === 'x-abc123'));   // entra en la exportación
  assert.equal((await call('POST', '/api/records', ck, { uid: 'x-prueba-1', kind: 'x-abc123', remove: true })).code, 200);
  assert.equal(JSON.parse((await call('GET', '/api/records', ck)).out).rows.filter(r => r.kind === 'x-abc123').length, 0);
  // la configuración con secciones se guarda y vuelve igual
  const cfg = { collections: [{ id: 'x-abc123', name: 'Partners', noun: 'partner', states: ['Nuevo', 'Activo'], fields: [{ k: 'f1', l: 'Prioridad', t: 'sel', o: ['Alta', 'Baja'] }], contact: true }], qs: ['¿Qué haces?'], onboarded: true };
  assert.equal((await put('main', 'config', cfg)).code, 200);
  assert.deepEqual(JSON.parse((await call('GET', '/api/records', ck)).out).rows.find(r => r.kind === 'config').data.collections[0].fields[0].o, ['Alta', 'Baja']);

  // El copiloto (mismas herramientas que el MCP) lee y escribe en secciones propias, respetando estados y tipos
  await call('PUT', '/api/copilot/settings', ck, { provider: 'anthropic', key: 'sk-ant-llave-de-prueba-9999', write: true });
  const turn = async input => { let first = true; global.fetch = async (u, o) => { const b = JSON.parse(o.body), f = first; first = false; return { ok: true, status: 200, json: async () => f ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: input.tool, input: input.args }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(b.messages.at(-1).content[0].content) }] } }; };
    const r = JSON.parse((await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'x' }] })).out); return { ...r, tool: JSON.parse(JSON.parse(r.reply || '"{}"') || '{}') }; };
  const bad = async args => (await turn({ tool: 'save_section_record', args })).tool.error;
  assert(/does not exist/.test(await bad({ section: 'Nada', name: 'x' })));
  assert(/one of: Nuevo, Activo/.test(await bad({ section: 'Partners', name: 'x', state: 'Raro' })));
  assert(/Unknown field/.test(await bad({ section: 'partners', name: 'x', fields: { Otro: 'a' } })));
  assert(/one of: Alta, Baja/.test(await bad({ section: 'Partners', name: 'x', fields: { prioridad: 'Media' } })));
  const ok = (await turn({ tool: 'save_section_record', args: { section: 'Partners', name: 'Acme Partner', state: 'Activo', fields: { Prioridad: 'Alta' } } })).tool;
  assert(ok.uid && ok.saved.estado === 'Activo' && Object.values(ok.saved).includes('Alta'));
  const ls = (await turn({ tool: 'list_sections', args: { section: 'Partners' } })).tool.sections[0];
  assert.equal(ls.records.length, 1); assert.equal(ls.records[0].name, 'Acme Partner'); assert.equal(ls.records[0].Prioridad, 'Alta');
  const up = (await turn({ tool: 'save_section_record', args: { section: 'Partners', uid: ok.uid, state: 'Nuevo' } })).tool; assert.equal(up.uid, ok.uid);
  assert.equal((await turn({ tool: 'list_sections', args: {} })).tool.sections[0].records[0].state, 'Nuevo');
  console.log('copiloto en secciones ok');
  console.log('secciones propias ok');
})().catch(e => { console.error(e); process.exit(1); });
