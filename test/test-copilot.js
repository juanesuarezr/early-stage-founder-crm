// node test/test-copilot.js  (copiloto con un proveedor de IA falso; Postgres real en memoria)
const assert = require('assert'), path = require('path'), crypto = require('crypto');
Object.assign(process.env, { CRM_PASSWORD: 'pw-de-prueba-1', CRM_API_KEY: 'key-de-prueba', DATA_DIR: 'memory://' }); delete process.env.DATABASE_URL; delete process.env.MULTIUSER;
const h = require(path.join(__dirname, '..', 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, out, hd }; };
const session = crypto.createHmac('sha256', process.env.CRM_PASSWORD).update('session').digest('hex'), ck = { cookie: 's=' + session };
const J = r => JSON.parse(r.out);
(async () => {
  assert.equal((await call('GET', '/api/copilot/settings')).code, 401);
  assert.equal((await call('GET', '/api/copilot/settings', { authorization: 'Bearer key-de-prueba' })).code, 401);   // la llave no configura el copiloto
  assert.equal(J(await call('GET', '/api/copilot/settings', ck)).saved, false);
  assert.equal((await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'hola' }] })).code, 400);   // sin IA conectada
  assert.equal((await call('PUT', '/api/copilot/settings', ck, { provider: 'otro' })).code, 400);
  assert.equal((await call('PUT', '/api/copilot/settings', ck, { provider: 'anthropic', key: 'corta' })).code, 400);
  const put = J(await call('PUT', '/api/copilot/settings', ck, { provider: 'anthropic', model: 'claude-sonnet-5-5', key: 'sk-ant-llave-secreta-1234' }));
  assert.equal(put.saved, true); assert.equal(put.hint, '…1234'); assert(!JSON.stringify(put).includes('secreta'));
  assert(!(await call('GET', '/api/copilot/settings', ck)).out.includes('secreta'));
  assert(!(await call('GET', '/api/records', ck)).out.includes('secreta') && !(await call('GET', '/api/export', { authorization: 'Bearer key-de-prueba' })).out.includes('secreta'));   // la llave de IA nunca sale

  const seen = []; global.fetch = async (url, o) => { const b = JSON.parse(o.body); seen.push({ url, headers: o.headers, b });
    const first = !JSON.stringify(b.messages).includes('tool_result');
    return { ok: true, status: 200, json: async () => first ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'get_crm_overview', input: {} }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tienes 0 contactos.' }] } }; };
  const r = await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: '¿Cómo voy?' }] }); assert.equal(r.code, 200, r.out);
  assert.equal(J(r).reply, 'Tienes 0 contactos.'); assert.deepEqual(J(r).actions.map(a => [a.tool, a.write, a.ok]), [['get_crm_overview', false, true]]);
  assert.equal(seen[0].url, 'https://api.anthropic.com/v1/messages'); assert.equal(seen[0].headers['x-api-key'], 'sk-ant-llave-secreta-1234');
  assert(seen[0].b.tools.length > 5 && !seen[0].b.tools.some(t => t.name === 'create_contact'));   // no permission de edición no se ofrecen herramientas de escritura
  assert(seen[1].b.messages.at(-1).content[0].content.includes('"contacts"'));                     // el resultado de la herramienta volvió al modelo
  await call('PUT', '/api/copilot/settings', ck, { write: true });
  seen.length = 0; await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'x' }] });
  assert(seen[0].b.tools.some(t => t.name === 'create_contact'));
  global.fetch = async (url, o) => { const b = JSON.parse(o.body), first = !JSON.stringify(b.messages).includes('tool_result');
    return { ok: true, status: 200, json: async () => first ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'create_contact', input: { name: 'Ana Prueba', company: 'Acme' } }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Listo.' }] } }; };
  const w = await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'crea a Ana' }] }); assert.deepEqual(J(w).actions.map(a => [a.tool, a.write, a.ok]), [['create_contact', true, true]]);
  assert.equal(J(await call('GET', '/api/leads?q=Ana', { authorization: 'Bearer key-de-prueba' })).total, 1);
  await call('PUT', '/api/copilot/settings', ck, { provider: 'openai', model: 'gpt-4o', write: false });
  global.fetch = async (url, o) => { const b = JSON.parse(o.body), first = !b.messages.some(m => m.role === 'tool'); assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: first ? { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_contacts', arguments: '{"q":"Ana"}' } }] } : { role: 'assistant', content: 'Encontré 1 contacto.' } }] }) }; };
  const o = await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'busca a Ana' }] }); assert.equal(J(o).reply, 'Encontré 1 contacto.'); assert.equal(J(o).actions[0].tool, 'search_contacts');
  global.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Incorrect API key' } }) });
  const e = await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'user', content: 'x' }] }); assert.equal(e.code, 502); assert(!e.out.includes('secreta'));
  assert.equal((await call('POST', '/api/copilot/chat', ck, { messages: [{ role: 'assistant', content: 'x' }] })).code, 400);
  assert.equal((await call('POST', '/api/copilot/chat', ck, { messages: [] })).code, 400);
  console.log('copiloto ok');
})().catch(e => { console.error(e); process.exit(1); });
