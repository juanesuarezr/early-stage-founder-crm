// node test/test-multiuser.js  (modo multiusuario con Postgres real en memoria: aislamiento entre cuentas)
const assert = require('assert'), path = require('path');
Object.assign(process.env, { MULTIUSER: '1', SESSION_SECRET: 'test-secret', DATA_DIR: 'memory://' }); delete process.env.DATABASE_URL;
const h = require(path.join(__dirname, '..', 'api/index.js'));
const call = async (method, url, headers = {}, body) => {
  let code, out, hd;
  await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } });
  return { code, out, hd };
};
const cookieOf = r => /m=([^;]+)/.exec(r.hd['Set-Cookie'])[1];
(async () => {
  assert.equal((await call('GET', '/')).code, 200);                                       // portada = crear cuenta
  assert.equal((await call('GET', '/api/leads')).code, 401);
  assert.equal((await call('POST', '/signup', {}, { email: 'malo', password: 'abcdefgh' })).code, 400);
  assert.equal((await call('POST', '/signup', {}, { email: 'a@ejemplo.com', password: 'corta' })).code, 400);
  const A = await call('POST', '/signup', {}, { email: 'ana@ejemplo.com', password: 'clave-segura-1' }); assert.equal(A.code, 200);
  const keyA = /fcrm_1_[0-9a-f]{48}/.exec(A.out)[0], ckA = { cookie: 'm=' + cookieOf(A) };
  assert.equal((await call('POST', '/signup', {}, { email: 'ANA@ejemplo.com', password: 'otra-clave-1' })).code, 400);   // correo repetido
  const B = await call('POST', '/signup', {}, { email: 'beto@ejemplo.com', password: 'clave-segura-2' });
  const keyB = /fcrm_\d+_[0-9a-f]{48}/.exec(B.out)[0], ckB = { cookie: 'm=' + cookieOf(B) };

  assert.equal((await call('POST', '/login', {}, { email: 'ana@ejemplo.com', password: 'mala' })).code, 401);
  assert.equal((await call('POST', '/login', {}, { email: 'ana@ejemplo.com', password: 'clave-segura-1' })).code, 303);
  assert.equal((await call('GET', '/', ckA)).code, 200); assert(/<title>/.test((await call('GET', '/', ckA)).out));   // pantalla del CRM
  assert.equal((await call('GET', '/', { cookie: 'm=1.' + '0'.repeat(64) })).code, 200);                       // cookie falsa: vuelve a la portada
  assert.equal((await call('GET', '/api/state', { cookie: 'm=1.' + '0'.repeat(64) })).code, 401);

  // Ana crea datos con su llave; Beto no los ve ni por pantalla ni por API
  const post = (k, url, b) => call('POST', url, { authorization: 'Bearer ' + k }, b);
  assert.equal((await post(keyA, '/api/leads', { name: 'Contacto de Ana', company: 'Acme' })).code, 201);
  assert.equal((await post(keyA, '/api/accelerators', { name: 'Programa X', cohorts: '2027' })).code, 201);
  assert.equal(JSON.parse((await call('GET', '/api/state', ckA)).out).leads.length, 1);
  assert.equal(JSON.parse((await call('GET', '/api/state', ckB)).out).leads.length, 0);
  assert.equal(JSON.parse((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyB })).out).total, 0);
  assert.equal(JSON.parse((await call('GET', '/api/accelerators', { authorization: 'Bearer ' + keyB })).out).total, 0);
  assert.equal((await post(keyB, '/api/leads', { name: 'Contacto de Beto' })).code, 201);
  assert.equal(JSON.parse((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyA })).out).total, 1);   // el id 1 de Beto no pisa el de Ana
  assert.equal((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyA.replace(/.$/, c => c == '0' ? '1' : '0') })).code, 401); // llave alterada
  assert.equal((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyB.replace(/_\d+_/, '_1_') })).code, 401); // llave de Beto con el id de Ana

  // la llave no abre la pantalla ni la cuenta; la cookie sí; regenerar invalida la anterior
  assert.equal((await call('GET', '/api/state', { authorization: 'Bearer ' + keyA })).code, 401);
  assert.equal((await call('POST', '/account', { authorization: 'Bearer ' + keyA })).code, 403);
  const R = await call('POST', '/account', ckA), keyA2 = /fcrm_1_[0-9a-f]{48}/.exec(R.out)[0];
  assert.equal((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyA })).code, 401);
  assert.equal((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyA2 })).code, 200);

  // MCP por cuenta: OAuth con correo+contraseña; cada token ve solo su cuenta; una llave nueva lo revoca
  const crypto = require('crypto'), HOST = { host: 'localhost:3000' }, ver = crypto.randomBytes(40).toString('base64url'), chal = crypto.createHash('sha256').update(ver).digest('base64url');
  const reg = JSON.parse((await call('POST', '/oauth/register', HOST, { redirect_uris: ['https://chatgpt.com/cb'] })).out);
  const authz = pw => call('POST', '/oauth/authorize', HOST, { client_id: reg.client_id, redirect_uri: 'https://chatgpt.com/cb', code_challenge: chal, state: 's', email: 'beto@ejemplo.com', password: pw, write: '1' });
  assert.equal((await authz('mala')).code, 401);
  const code = new URL((await authz('clave-segura-2')).hd.Location).searchParams.get('code');
  const tok = JSON.parse((await call('POST', '/oauth/token', HOST, { grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: 'https://chatgpt.com/cb', code_verifier: ver })).out);
  const rpc = (t, name, args) => call('POST', '/mcp', { ...HOST, authorization: 'Bearer ' + t }, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args || {} } });
  const ov = JSON.parse((await rpc(tok.access_token, 'get_crm_overview')).out).result.structuredContent;
  assert.equal(ov.contacts.total, 1);                                                                 // Beto tiene 1 contacto; los de Ana no aparecen
  assert.equal(JSON.parse((await rpc(tok.access_token, 'create_contact', { name: 'Desde MCP' })).out).result.isError, undefined);
  assert.equal(JSON.parse((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyB })).out).total, 2);   // se escribió en la cuenta de Beto
  assert.equal(JSON.parse((await call('GET', '/api/leads', { authorization: 'Bearer ' + keyA2 })).out).total, 1);  // y no en la de Ana
  await call('POST', '/account', ckB);                                                                // llave nueva = revoca los tokens MCP
  assert.equal((await rpc(tok.access_token, 'get_crm_overview')).code, 401);
  // lo que no existe en este modo
  for (const u of ['/s/abcd']) assert.equal((await call('GET', u, ckA)).code, 404, u);
  console.log('multiusuario ok');
})().catch(e => { console.error(e); process.exit(1); });
