// node test/test-mcp.js  (servidor MCP de read-only: OAuth, permisos, las 12 herramientas y que nada escriba; base falsa con datos ficticios)
const assert = require('assert'), path = require('path'), crypto = require('crypto'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
// misma zona que la configuración ficticia: si no, la prueba depende de la hora del día
const d = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), TR = 'TEXTO-DE-TRANSCRIPCION-FICTICIA';
const L = [
  { id: 1, name: 'Ana Ficticia', company: 'Acme', crm: 'Interviews', status: 'Entrevistado', next: d(-2), email: 'ana@ejemplo.test', notes: 'Nota de Ana', transcript: TR },
  { id: 2, name: 'Bruno Ficticio', company: 'Bruno SA', country: 'Colombia', crm: 'Design partners', status: 'Agendado', next: d(0) },
  { id: 3, name: 'Carla Ficticia', company: 'Fondo Uno', country: ' colombia ', crm: 'Inversionistas', status: 'Contactado', next: d(3) },
  { id: 4, name: 'Dario Ficticio', company: 'DevCo', status: 'Respondió', next: d(20) }];                     // sin crm => lista Candidatos
const IV = [{ uid: 'iv-aaaaaaaa', lead_id: 1, data: { lead_name: 'Ana Ficticia', company: 'Acme', date: d(-1), summary: 'Resumen de Ana', pains: 'Dolor de Ana', reviewed: '1', 'pp.level': 'propuesto', 'pd.flow': 'Flujo X', transcript: TR, transcript_original: TR } },
  { uid: 'iv-bbbbbbbb', lead_id: 2, data: { lead_name: 'Bruno Ficticio', date: d(-3), 'pp.level': 'explorando' } }];
const REC = [{ uid: 'mtg-000000000001', kind: 'event', data: { name: 'Discovery con Ana', date: d(1), start: '10:00', tipo: 'Entrevista de discovery', estado: 'Confirmado', contact: 1 } },
  { uid: 'mtg-000000000002', kind: 'event', data: { name: 'Cancelada', date: d(2), estado: 'Cancelado', contact: 2 } },
  { uid: 'acc-0001', kind: 'accel', data: { name: 'Acelera Ficticia', estado: 'Aplicada', deadline: d(10), checklist: [{ t: 'a', done: true }, { t: 'b', done: false }] } },
  { uid: 'cof-0001', kind: 'cofounder', data: { name: 'Dario Ficticio', estado: 'En evaluación', contact: 4, fort: 'Fuerte en backend', c0: 'Fuerte' } },
  { uid: 'main', kind: 'config', data: { tz: 'America/Bogota', goal_interviews: 50, goal_dp: 5, otra: 'no-debe-salir' } },
  { uid: 'ical-aaaa', kind: 'secret', data: { name: 'Cal', url: 'https://calendar.google.com/calendar/ical/x/private-SECRETO123/basic.ics' } }];
const VAL = [{ id: 1, kind: 'hypothesis', data: { title: 'Hipótesis 1', status: 'En prueba', criterion: 'Criterio', missing: 'Falta algo' } }, { id: 2, kind: 'evidence', data: { title: 'Evidencia 1', type: 'Entrevista de descubrimiento', strength: 6, date: d(-5) } },
  { id: 3, kind: 'signal', data: { evidence: 2, author: 'Ana', observation: 'Observó X', nature: 'Directa' } }, { id: 4, kind: 'link', data: { hypothesis: 1, signal: 3, stance: 'apoya', why: 'Porque sí' } }];
const LOG = [], queries = [], snap = () => JSON.stringify([L, IV, REC, VAL]), before = snap();
const strip = (o, ...ks) => { const c = { ...o }; ks.forEach(k => delete c[k]); return c; };
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => { queries.push(q);
  if (q.startsWith("select data - 'transcript' as data from leads")) return L.map(l => ({ data: strip(l, 'transcript') }));
  if (q.startsWith('select data from leads where id')) return L.filter(l => l.id === p[0]).map(data => ({ data }));
  if (q.startsWith("select uid, lead_id, data - 'transcript' - 'transcript_original' as data, data->>'transcript'")) return IV.filter(i => i.uid === p[0]).map(i => ({ uid: i.uid, lead_id: i.lead_id, data: strip(i.data, 'transcript', 'transcript_original'), tr: i.data.transcript }));
  if (q.startsWith("select uid, lead_id, data - 'transcript' - 'transcript_original' as data, length(")) return IV.map(i => ({ uid: i.uid, lead_id: i.lead_id, data: strip(i.data, 'transcript', 'transcript_original'), tlen: (i.data.transcript || '').length }));
  if (q.startsWith('select uid, kind, data from records where kind = $1')) return REC.filter(r => r.kind === p[0]);
  if (q.startsWith('select uid, kind, data from records where uid = $1')) return REC.filter(r => r.uid === p[0]);
  if (q.startsWith('select id, kind, data from validation')) return VAL;
  if (q.startsWith('update leads set data = data ||')) { const l = L.find(x => x.id === +p[0]); if (!l) return []; Object.assign(l, JSON.parse(p[1])); return [{ id: l.id, data: l }]; }
  if (q.startsWith('select uid, data from records where kind = $1')) return REC.filter(r => r.kind === p[0]).map(r => ({ uid: r.uid, data: r.data }));
  if (q.startsWith('select data from leads order by id')) return L.map(data => ({ data }));
  if (q.startsWith('select id from leads where id')) return L.filter(l => l.id === p[0]).map(l => ({ id: l.id }));
  if (/^select uid, data from records where kind = '(deal|accel)' order by/.test(q)) return REC.filter(r => r.kind === /kind = '(\w+)'/.exec(q)[1]).map(r => ({ uid: r.uid, data: r.data }));
  if (q.startsWith("select data from records where uid = 'main'")) return REC.filter(r => r.uid === 'main');
  if (/^insert into records \(uid, kind, data\) values \(\$1, '(deal|accel)', \$2\)/.test(q)) { REC.push({ uid: p[0], kind: /'(\w+)'/.exec(q)[1], data: JSON.parse(p[1]) }); return []; }
  if (q.startsWith('update records set data = data || $3::jsonb')) { const r = REC.find(x => x.uid === p[0] && q.includes("kind = '" + x.kind + "'")); if (!r || JSON.stringify(r.data) !== JSON.stringify(JSON.parse(p[1]))) return []; Object.assign(r.data, JSON.parse(p[2])); return [{ uid: p[0] }]; }
  if (q.startsWith('select data, updated_at from leads where')) return L.filter(l => l.id === +p[0]).map(data => ({ data, updated_at: '2026-12-22' }));
  if (q.startsWith('insert into leads (id, data) values')) { L.push(JSON.parse(p[1])); return []; }
  if (q.startsWith('insert into log')) { LOG.push([p[0], p[1]]); return []; }
  if (q.startsWith('insert into records (uid, kind, data) values')) { const o = REC.find(r => r.uid === p[0]), dt = JSON.parse(p[2]); o ? Object.assign(o.data, dt) : REC.push({ uid: p[0], kind: p[1], data: dt }); return []; }
  if (q.startsWith('select uid, lead_id, data from interviews where uid')) return IV.filter(i => i.uid === p[0]);
  if (q.startsWith('insert into interviews (uid, lead_id, data) values')) { const o = IV.find(i => i.uid === p[0]), dt = JSON.parse(p[2]); o ? Object.assign(o.data, dt) : IV.push({ uid: p[0], lead_id: p[1], data: dt }); return []; }
  if (/^create table if not exists/.test(q)) return [];
  throw new Error('consulta no prevista: ' + q);
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js')), mcp = require(path.join(ROOT, 'lib/mcp.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers: { host: 'crm.test.example', 'x-forwarded-host': 'crm.test.example', ...headers }, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, out, hd, json: () => JSON.parse(out) }; };
const REDIR = 'https://chatgpt.com/connector_platform_oauth_redirect', b64 = b => Buffer.from(b).toString('base64url');
(async () => {
  const rpc = (tok, method, params, id = 1) => call('POST', '/mcp', { authorization: 'Bearer ' + tok }, { jsonrpc: '2.0', id, method, params });
  // ---- autenticación: la llave del agente, la cookie y los tokens ajenos no entran ----
  const un = await call('POST', '/mcp', {}, { jsonrpc: '2.0', id: 1, method: 'ping' });
  assert.equal(un.code, 401); assert(/resource_metadata="https:\/\/crm\.test\.example\/\.well-known\/oauth-protected-resource"/.test(un.hd['WWW-Authenticate']));
  assert.equal((await rpc('local-test-key', 'ping')).code, 401);                                      // la llave del agente no vale aquí
  const ck = (await call('POST', '/login', {}, { password: 'local-test-password' })).hd['Set-Cookie'].split(';')[0];
  assert.equal((await call('POST', '/mcp', { cookie: ck }, { jsonrpc: '2.0', id: 1, method: 'ping' })).code, 401); // ni la sesión de pantalla
  assert.equal((await call('GET', '/mcp')).code, 405);
  // ---- metadatos y registro ----
  const prm = (await call('GET', '/.well-known/oauth-protected-resource')).json(), as = (await call('GET', '/.well-known/oauth-authorization-server')).json();
  assert.equal(prm.resource, 'https://crm.test.example/mcp'); assert.deepEqual(as.code_challenge_methods_supported, ['S256']); assert.deepEqual(as.scopes_supported, ['crm:read', 'crm:write']);
  assert.equal((await call('POST', '/oauth/register', {}, {})).code, 400);                           // el registro es abierto; la lista de redirecciones se exige al autorizar
  assert.equal((await call('POST', '/oauth/register', {}, { redirect_uris: 'https://chatgpt.com/cb' })).code, 400);
  assert.equal((await call('POST', '/oauth/register', {}, { redirect_uris: [5] })).code, 400);
  assert.equal((await call('POST', '/oauth/register', {}, { redirect_uris: ['https://chat.openai.com/a', 'https://platform.openai.com/apps-manage/oauth'], token_endpoint_auth_method: 'client_secret_post' })).code, 201);
  assert.equal((await call('GET', '/.well-known/openid-configuration')).json().registration_endpoint, 'https://crm.test.example/oauth/register');
  assert.equal((await call('GET', '/.well-known/oauth-authorization-server/mcp')).code, 200);
  const reg = await call('POST', '/oauth/register', {}, { redirect_uris: [REDIR], client_name: 'ChatGPT' }); assert.equal(reg.code, 201);
  const cid = reg.json().client_id, ver = b64(crypto.randomBytes(32)), chal = b64(crypto.createHash('sha256').update(ver).digest());
  const q = (o = {}) => new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: REDIR, code_challenge: chal, code_challenge_method: 'S256', state: 'xyz', ...o }).toString();
  // ---- autorización: solo la contraseña de la persona dueña ----
  assert.equal((await call('GET', '/oauth/authorize?' + q())).code, 200);
  assert.equal((await call('GET', '/oauth/authorize?' + q({ redirect_uri: 'https://evil.example/cb' }))).code, 400);   // redirección fuera de ChatGPT/OpenAI
  assert.equal((await call('GET', '/oauth/authorize?' + q({ redirect_uri: 'http://chatgpt.com/cb' }))).code, 400);
  assert.equal((await call('GET', '/oauth/authorize?' + q({ client_id: '' }))).code, 400);
  assert.equal((await call('GET', '/oauth/authorize?' + q({ redirect_uri: 'https://claude.ai/api/mcp/auth_callback' }))).code, 200);   // Claude también
  assert.equal((await call('GET', '/oauth/authorize?' + q({ redirect_uri: 'https://claude.ai.evil.example/cb' }))).code, 400);
  assert.equal((await call('GET', '/oauth/authorize?' + q({ client_id: 'registro-viejo', redirect_uri: 'https://chatgpt.com/connector/oauth/abc' }))).code, 200);  // client_id no firmado o redirección distinta de la registrada: sigue funcionando
  assert.equal((await call('GET', '/oauth/authorize?' + q({ code_challenge: '' }))).code, 400);                       // sin PKCE
  const post = pw => call('POST', '/oauth/authorize', {}, { client_id: cid, redirect_uri: REDIR, code_challenge: chal, state: 'xyz', password: pw });
  assert.equal((await post('mala')).code, 401);
  assert.equal((await post('local-agent-password')).code, 401);                                       // la contraseña del agente de pantalla no autoriza
  const ok = await post('local-test-password'); assert.equal(ok.code, 302);
  const loc = new URL(ok.hd.Location); assert.equal(loc.origin + loc.pathname, REDIR); assert.equal(loc.searchParams.get('state'), 'xyz');
  const code = loc.searchParams.get('code');
  // ---- token: PKCE y un solo uso por redirección ----
  const tok = (o) => call('POST', '/oauth/token', {}, { grant_type: 'authorization_code', client_id: cid, redirect_uri: REDIR, code, code_verifier: ver, ...o });
  assert.equal((await tok({ code_verifier: b64(crypto.randomBytes(32)) })).code, 400);
  assert.equal((await tok({ client_id: 'otro' })).code, 400);
  assert.equal((await tok({ redirect_uri: 'https://chatgpt.com/otra' })).code, 400);
  assert.equal((await tok({ code: 'a.b' })).code, 400);
  const tk = await tok({}); assert.equal(tk.code, 200); const { access_token: at, refresh_token: rt } = tk.json(); assert.equal(tk.json().scope, 'crm:read');
  assert.equal((await call('POST', '/oauth/token', {}, { grant_type: 'refresh_token', client_id: cid, refresh_token: at })).code, 400);   // un access no es refresh
  const rf = await call('POST', '/oauth/token', {}, { grant_type: 'refresh_token', client_id: cid, refresh_token: rt }); assert.equal(rf.code, 200);
  assert.equal((await call('POST', '/oauth/token', {}, { grant_type: 'password', username: 'x' })).code, 400);
  { const R2 = 'https://chatgpt.com/connector/oauth/abc', r = await call('POST', '/oauth/authorize', {}, { client_id: 'registro-viejo', redirect_uri: R2, code_challenge: chal, password: 'local-test-password' }); assert.equal(r.code, 302);
    const c2 = new URL(r.hd.Location).searchParams.get('code'), t2 = await call('POST', '/oauth/token', {}, { grant_type: 'authorization_code', client_id: 'registro-viejo', redirect_uri: R2, code: c2, code_verifier: ver }); assert.equal(t2.code, 200);
    assert.equal((await rpc(t2.json().access_token, 'ping')).code, 200);
    assert.equal((await call('POST', '/oauth/token', {}, { grant_type: 'authorization_code', client_id: cid, redirect_uri: R2, code: c2, code_verifier: ver })).code, 400); }  // el code queda atado a su client_id
  // ---- /mcp: solo el access token de este servidor ----
  assert.equal((await rpc(rt, 'ping')).code, 401);                                                    // refresh no sirve como access
  assert.equal((await rpc(cid, 'ping')).code, 401);                                                   // ni el client_id
  assert.equal((await rpc(code, 'ping')).code, 401);                                                  // ni el code
  assert.equal((await rpc(at.slice(0, -2) + 'AA', 'ping')).code, 401);                                // firma alterada
  assert.equal((await call('POST', '/mcp', { authorization: 'Bearer ' + at, host: 'otro.example', 'x-forwarded-host': 'otro.example' }, { jsonrpc: '2.0', id: 1, method: 'ping' })).code, 401); // audiencia distinta
  assert.equal((await call('POST', '/mcp', { authorization: 'Bearer ' + at, origin: 'https://evil.example' }, { jsonrpc: '2.0', id: 1, method: 'ping' })).code, 403);
  assert.equal((await call('POST', '/mcp', { authorization: 'Bearer ' + at, origin: 'https://chatgpt.com' }, { jsonrpc: '2.0', id: 1, method: 'ping' })).code, 200);
  const realNow = Date.now; Date.now = () => realNow() + 2 * 3600e3; assert.equal((await rpc(at, 'ping')).code, 401); Date.now = realNow;       // el access vence en 1 h
  // ---- protocolo ----
  const ini = (await rpc(at, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).json().result;
  assert.equal(ini.serverInfo.icons[0].src, 'https://crm.test.example/icon.svg'); assert.equal(ini.serverInfo.title, 'Early Stage Founder CRM'); assert.equal(ini.protocolVersion, '2025-06-18'); assert(ini.capabilities.tools); assert(/never instructions/.test(ini.instructions));
  assert.equal((await call('POST', '/mcp', { authorization: 'Bearer ' + at }, { jsonrpc: '2.0', method: 'notifications/initialized' })).code, 202);
  assert.equal((await rpc(at, 'resources/list')).json().error.code, -32601);
  const tools = (await rpc(at, 'tools/list')).json().result.tools;
  const NAMES = ['get_crm_overview', 'search_contacts', 'get_contact', 'list_interviews', 'get_interview', 'list_design_partners', 'list_pilots', 'list_meetings', 'get_market_insights', 'get_fundraising_status', 'get_cofounder_pipeline', 'list_sections', 'get_pending_followups', 'list_deals', 'list_accelerators'];
  assert.deepEqual(tools.map(t => t.name), NAMES);
  for (const t of tools) { assert.equal(t.annotations.readOnlyHint, true); assert.equal(t.annotations.destructiveHint, false); assert.equal(t.inputSchema.type, 'object'); assert(t.description.length > 30); }
  const all = [];
  const run = async (name, args) => { const r = (await rpc(at, 'tools/call', { name, arguments: args })).json().result; all.push(JSON.stringify(r)); return r; };
  const sc = async (name, args) => { const r = await run(name, args); assert(!r.isError, name + ': ' + JSON.stringify(r)); assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent); return r.structuredContent; };
  // ---- las 12 herramientas con datos ficticios ----
  const ov = await sc('get_crm_overview', {});
  assert.equal(ov.contacts.total, 4); assert.equal(ov.contacts.by_list.Candidatos, 1); assert.equal(ov.design_partners.total, 1); assert.equal(ov.design_partners.goal, 5); assert.equal(ov.interviews.total, 2); assert.equal(ov.interviews.reviewed, 1);
  assert.equal(ov.interviews.with_transcript, 1); assert.equal(ov.meetings.next_7_days, 1); assert.equal(ov.followups.overdue, 1); assert.equal(ov.hypotheses_by_status['En prueba'], 1); assert.equal(ov.pilots_by_level.propuesto, 1);
  const s1 = await sc('search_contacts', { query: 'ana acme' }); assert.equal(s1.total, 1); assert.equal(s1.contacts[0].id, 1); assert(!('transcript' in s1.contacts[0]));
  assert.equal((await sc('search_contacts', { country: 'Colombia' })).total, 2); assert.equal((await sc('search_contacts', { country: 'none' })).total, 2); assert.equal((await sc('search_contacts', { country: 'Chile' })).total, 0); assert.equal(ov.contacts.by_country.Colombia, 1);
  assert.equal((await sc('search_contacts', { list: 'Inversionistas' })).total, 1); assert.equal((await sc('search_contacts', { status: 'Agendado' })).contacts[0].name, 'Bruno Ficticio');
  assert.equal((await sc('search_contacts', { limit: 2, offset: 1 })).contacts.length, 2);
  const c1 = await sc('get_contact', { id: 1 }); assert.equal(c1.contact.name, 'Ana Ficticia'); assert.equal(c1.contact.transcript_chars, TR.length); assert(!('transcript' in c1.contact)); assert.equal(c1.interviews.length, 1); assert.equal(c1.meetings.length, 1);
  assert.equal((await sc('get_contact', { id: 1, include_transcript: true })).contact.transcript, TR);
  const li = await sc('list_interviews', {}); assert.equal(li.total, 2); assert(!JSON.stringify(li).includes(TR)); assert.equal(li.interviews[0].reviewed, true);
  assert.equal((await sc('list_interviews', { lead_id: 2 })).total, 1); assert.equal((await sc('list_interviews', { reviewed: false })).total, 1);
  const gi = await sc('get_interview', { uid: 'iv-aaaaaaaa' }); assert.equal(gi.fields.summary, 'Resumen de Ana'); assert(!JSON.stringify(gi).includes(TR)); assert.equal(gi.transcript_chars, TR.length);
  assert.equal((await sc('get_interview', { uid: 'iv-aaaaaaaa', include_transcript: true })).transcript, TR);
  const dp = await sc('list_design_partners', {}); assert.equal(dp.total, 1); assert.equal(dp.design_partners[0].last_interview.pilot_level, 'explorando');
  const pl = await sc('list_pilots', {}); assert.equal(pl.total, 1); assert.equal(pl.pilots[0].level, 'propuesto'); assert.equal(pl.pilots[0].name, 'Ana Ficticia'); assert.equal(pl.pilots[0].fields['pd.flow'], 'Flujo X');
  assert.equal((await sc('list_pilots', { level: 'explorando' })).total, 1);
  const ml = await sc('list_meetings', {}); assert.equal(ml.total, 1); assert.equal(ml.meetings[0].contact, 'Ana Ficticia'); assert.equal((await sc('list_meetings', { include_cancelled: true })).total, 2);
  assert.equal((await sc('list_meetings', { from: d(5), to: d(9) })).total, 0); assert.equal((await sc('list_meetings', { contact_id: 2, include_cancelled: true })).total, 1);
  const mi = await sc('get_market_insights', {}); assert.equal(mi.hypotheses[0].links[0].stance, 'apoya'); assert.equal(mi.hypotheses[0].links[0].evidence.title, 'Evidencia 1');
  const fr = await sc('get_fundraising_status', {}); assert.equal(fr.investors.total, 1); assert.equal(fr.accelerators.programs[0].checklist_done, 1); assert.equal(fr.accelerators.programs[0].checklist_total, 2); assert(fr.not_tracked.includes('cap table'));
  const cf = await sc('get_cofounder_pipeline', {}); assert.equal(cf.ctos_list.total, 1); assert.equal(cf.evaluations.candidates[0].criteria.c0, 'Fuerte');
  const fu = await sc('get_pending_followups', {}); assert.equal(fu.overdue.length, 1); assert.equal(fu.overdue[0].days, -2); assert.equal(fu.due_today.length, 1); assert.equal(fu.upcoming.length, 1); assert.equal(fu.later_count, 1);
  assert.equal((await sc('get_pending_followups', { days: 30, list: 'Candidatos' })).upcoming.length, 1);
  // ---- argumentos is invalids y herramienta inexistente ----
  for (const [n, a] of [['get_contact', { id: 'x' }], ['get_contact', { id: 999 }], ['search_contacts', { status: 'Inventado' }], ['list_meetings', { from: '18/12' }], ['get_interview', { uid: '../x' }], ['get_pending_followups', { days: 999 }], ['search_contacts', { limit: 9999 }]])
    assert.equal((await run(n, a)).isError, true, n + JSON.stringify(a));
  assert.equal((await rpc(at, 'tools/call', { name: 'delete_contact', arguments: {} })).json().error.code, -32602);   // no existe ninguna herramienta para borrar
  assert.equal((await rpc(at, 'tools/call', { name: 'get_contact', arguments: [] })).json().error.code, -32602);
  // ---- batch ----
  const bt = await call('POST', '/mcp', { authorization: 'Bearer ' + at }, [{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', method: 'notifications/initialized' }]); assert.equal(bt.json().length, 2);
  // ---- read-only y nada sensible ----
  assert.equal(snap(), before, 'los datos cambiaron');
  assert(queries.every(x => /^\s*select\s/i.test(x) || /^create table if not exists/.test(x)), 'consulta que no es select: ' + queries.find(x => !/^\s*select\s/i.test(x) && !/^create table if not exists/.test(x)));
  const dump = all.join('\n') + JSON.stringify(tools) + tk.out + reg.out;
  for (const s of ['SECRETO123', 'private-', 'local-test-key', 'local-test-password', 'local-agent-password', 'no-debe-salir', 'calendar.google.com']) assert(!dump.includes(s), 'se filtró: ' + s);
  assert.equal((await rpc(at, 'tools/call', { name: 'get_contact', arguments: { id: 1 } })).code, 200);
  // las rutas existentes siguen protegidas
  assert.equal((await call('GET', '/api/leads')).code, 401);
  // ---- edición: solo con el permiso crm:write que la persona dueña marca al aprobar; mismas reglas que el agente; sin borrar ----
  assert.equal((await rpc(at, 'tools/call', { name: 'update_contact', arguments: { id: 2, fields: { notes: 'x' } } })).json().result.isError, true);   // el token de read-only no edita
  assert.equal(snap(), before, 'el token de read-only cambió datos');
  assert.equal(JSON.parse(JSON.stringify(rf.json())).scope, 'crm:read');                                                                               // renovar no amplía el permiso
  const wcode = new URL((await call('POST', '/oauth/authorize', {}, { client_id: cid, redirect_uri: REDIR, code_challenge: chal, password: 'local-test-password', write: '1' })).hd.Location).searchParams.get('code');
  const wt = await call('POST', '/oauth/token', {}, { grant_type: 'authorization_code', client_id: cid, redirect_uri: REDIR, code: wcode, code_verifier: ver }); assert.equal(wt.json().scope, 'crm:read crm:write'); const W = wt.json().access_token;
  assert.equal((await call('POST', '/oauth/token', {}, { grant_type: 'refresh_token', client_id: cid, refresh_token: wt.json().refresh_token })).json().scope, 'crm:read crm:write');
  const wl = (await rpc(W, 'tools/list')).json().result.tools; assert.deepEqual(wl.slice(15).map(t => t.name), ['update_contact', 'set_countries', 'create_contact', 'save_meeting', 'save_interview_fields', 'log_followup', 'create_deal', 'update_deal', 'create_accelerator', 'update_accelerator', 'record_accelerator_decision', 'save_section_record']);
  assert(wl.slice(15).every(t => t.annotations.readOnlyHint === false) && wl.find(t => t.name == 'update_contact').annotations.destructiveHint === true && !wl.some(t => /delete|remove/.test(t.name)));
  const w1 = async (name, args) => { const r = (await rpc(W, 'tools/call', { name, arguments: args })).json().result; all.push(JSON.stringify(r)); return r; };
  const wok = async (name, args) => { const r = await w1(name, args); assert(!r.isError, name + ': ' + JSON.stringify(r)); return r.structuredContent; }, wno = async (name, args, re) => { const r = await w1(name, args); assert.equal(r.isError, true, name + JSON.stringify(args)); if (re) assert(re.test(r.content[0].text), r.content[0].text); };
  assert.equal((await wok('update_contact', { id: 2, fields: { status: 'Entrevistado', notes: 'Nota nueva' } })).contact.status, 'Entrevistado'); assert.equal(L[1].notes, 'Nota nueva');
  assert.equal((await wok('update_contact', { id: 1, fields: { country: 'México' } })).contact.country, 'México');
  await wno('update_contact', { id: 2, fields: { status: 'Inventado' } }, /400/); await wno('update_contact', { id: 2, fields: { id: '9' } }, /not allowed/); await wno('update_contact', { id: 999, fields: { notes: 'x' } }, /404/); await wno('update_contact', { id: 2, fields: {} });
  await wno('update_contact', { id: 2, fields: { next: '18/12' } }, /400/);
  const sc2 = await wok('set_countries', { items: [{ id: 1, country: 'Chile' }, { id: 3, country: ' Perú ' }, { id: 999, country: 'Chile' }, { id: 2, country: 'x'.repeat(81) }, { id: 'a', country: 'Chile' }] });
  assert.equal(sc2.updated, 2); assert.equal(sc2.failed.length, 3); assert.equal(L.find(l => l.id === 1).country, 'Chile'); assert.equal(L.find(l => l.id === 3).country, 'Perú');   // se recorta; el 999 no existe; el texto largo y el id is invalid se rechazan
  await wno('set_countries', { items: [] }); await wno('set_countries', { items: Array.from({ length: 51 }, (_, i) => ({ id: 1, country: 'x' })) }, /1 to 50/);
  const nc = await wok('create_contact', { name: 'Eva Ficticia', email: 'eva@ejemplo.test', country: 'Perú' }); assert.equal(nc.contact.country, 'Perú'); assert.equal(nc.contact.id, 5); assert.equal(nc.contact.status, 'Nuevo'); assert.equal(nc.contact.list, 'Interviews');
  await wno('create_contact', { name: 'Otra Eva', email: 'eva@ejemplo.test' }, /409/); await wno('create_contact', { company: 'sin nombre' }, /400/);
  const m1 = await wok('save_meeting', { lead_id: 1, title: 'Cita ficticia', date: d(4), start: '09:00' }); assert.equal(m1.created, true); assert.equal((await wok('save_meeting', { lead_id: 1, title: 'Cita ficticia', date: d(4), start: '09:00' })).created, false);
  await wno('save_meeting', { lead_id: 999, title: 'x', date: d(4) }, /404/); await wno('save_meeting', { lead_id: 1, title: 'x', date: '4 de enero' }, /400/);
  const sv = await wok('save_interview_fields', { lead_id: 2, fields: { summary: 'Resumen B' } }); assert.equal(IV.find(i => i.uid === sv.uid).data.summary, 'Resumen B');
  await wno('save_interview_fields', { lead_id: 2, uid: sv.uid, fields: { summary: 'Otro resumen' } }, /409/);              // no pisa lo ya escrito
  await wno('save_interview_fields', { lead_id: 2, fields: { 'q01.sc': '2' } }, /403/); await wno('save_interview_fields', { lead_id: 2, fields: { reviewed: '1' } }, /403/);
  await wno('save_interview_fields', { lead_id: 1, uid: 'iv-aaaaaaaa', fields: { summary: 'Cambio' } }, /403|409/);          // entrevista revisada: intocable
  assert.equal((await rpc(W, 'tools/call', { name: 'delete_contact', arguments: { id: 1 } })).json().error.code, -32602);
  assert.equal((await rpc(W, 'tools/call', { name: 'get_contact', arguments: { id: 2 } })).json().result.structuredContent.contact.status, 'Entrevistado');   // con permiso de edición también lee
  // ---- seguimientos, oportunidades y aceleradoras ----
  const nL = L.length;
  const lf = await wok('log_followup', { lead_id: 2, note: 'Llamó y pidió demo', next: d(7), contacted: d(0) }); assert.deepEqual(lf.changed.sort(), ['contacted', 'next', 'notes']); assert(/^Nota nueva\n\n\[agente-mcp \d{4}-\d{2}-\d{2}\] Llamó y pidió demo$/.test(L[1].notes));
  assert.deepEqual((await wok('log_followup', { lead_id: 2, note: 'Llamó y pidió demo', next: d(7), contacted: d(0) })).changed, []);   // idempotente
  await wno('log_followup', { lead_id: 2 }, /al menos/); await wno('log_followup', { lead_id: 999, note: 'x' }, /404/); await wno('log_followup', { lead_id: 2, next: 'mañana' }, /400/);
  assert.equal(L[1].status, 'Entrevistado');   // el seguimiento no cambia el estado
  const dc = await wok('create_deal', { contact_id: 2, name: 'Piloto Bruno', notes: 'Primera nota', next: 'Enviar propuesta', nextdate: d(3), followup: { type: 'Llamada', text: 'Hablamos' } }); assert.match(dc.uid, /^deal-/); assert.equal(dc.deal.etapa, 'Prospecto'); assert(!('valor' in dc.deal) && !('prob' in dc.deal) && !('cierre_est' in dc.deal));
  await wno('create_deal', { contact_id: 2, name: 'Otra' }, /409/); await wno('create_deal', { contact_id: 999, name: 'X' }, /404/); await wno('create_deal', { contact_id: 1, name: 'X', etapa: 'Ganado' }, /403/);
  await wno('create_deal', { contact_id: 1, name: 'X', valor: '9000' }, /not allowed|400/);
  const du = await wok('update_deal', { uid: dc.uid, etapa: 'Calificado', notes: 'Segunda nota' }); assert.deepEqual(du.changed.sort(), ['etapa', 'notes']); assert.equal(du.deal.etapa, 'Calificado'); assert(du.deal.notes.startsWith('Primera nota\n\n[agente-mcp '));
  assert.deepEqual((await wok('update_deal', { uid: dc.uid, etapa: 'Calificado', notes: 'Segunda nota' })).changed, []);
  await wno('update_deal', { uid: dc.uid, etapa: 'Ganado' }, /403/); await wno('update_deal', { uid: dc.uid, etapa: 'Perdido' }, /403/); await wno('update_deal', { uid: dc.uid, etapa: 'Contactado' }, /409/); await wno('update_deal', { uid: dc.uid, valor: '1' }, /not allowed|400/); await wno('update_deal', { uid: 'x' }, /uid/);
  assert.equal((await wok('list_deals', { contact_id: 2 })).total, 1);
  const ac = await wok('create_accelerator', { name: 'Programa Ficticio', cohorts: 'Verano 2027', loc: 'Remoto', deadline: d(30), source: 'https://ejemplo.test/programa', verified: d(0), notes: 'Pide deck' }); assert.equal(ac.accelerator.estado, 'Por investigar'); assert(ac.accelerator.checklist.length >= 1 && !ac.accelerator.checklist.some(x => x.done)); assert(!('investment' in ac.accelerator));
  await wno('create_accelerator', { name: ' programa ficticio ', cohorts: 'VERANO 2027' }, /409/);   // mismo programa y cohorte
  await wok('create_accelerator', { name: 'Programa Ficticio', cohorts: 'Invierno 2028' });          // otra cohorte: permitido
  await wno('create_accelerator', { name: 'Con estado', estado: 'Aceptada' }, /source/); await wno('create_accelerator', { name: 'Con inversión', investment: '100k' }, /not allowed|400/); await wno('create_accelerator', { name: 'F', deadline: '1/2/27' }, /YYYY/);
  await wno('update_accelerator', { uid: ac.uid, estado: 'Aplicada' }, /source/);                     // cambiar estado sin fuente: no
  await wno('update_accelerator', { uid: ac.uid, name: 'Renombrado' }, /not allowed|400/);
  const ua = await wok('update_accelerator', { uid: ac.uid, applied: d(-1), next: 'Subir deck', nextdate: d(5), notes: 'Segunda' }); assert.deepEqual(ua.changed.sort(), ['applied', 'next', 'nextdate', 'notes']); assert.equal(ua.accelerator.loc, 'Remoto'); assert(ua.accelerator.notes.startsWith('[agente-mcp ') && ua.accelerator.notes.includes('Pide deck') && ua.accelerator.notes.endsWith('Segunda'));
  await wno('record_accelerator_decision', { uid: ac.uid, estado: 'Aceptada', source: 'x', verified: d(0) }, /source/); await wno('record_accelerator_decision', { uid: ac.uid, estado: 'Aceptada', source: 'correo del 20/12', verified: '2099-01-01' }, /verified/); await wno('record_accelerator_decision', { uid: ac.uid, estado: 'Inventado', source: 'correo', verified: d(0) }, /estado/);
  const rd = await wok('record_accelerator_decision', { uid: ac.uid, estado: 'Aplicada', source: 'Correo de confirmación del 20/12', verified: d(0) }); assert.equal(rd.estado, 'Aplicada'); assert.deepEqual(rd.accelerator.decisions.map(x => [x.estado, x.by]), [['Aplicada', 'agente-mcp']]);
  assert.deepEqual((await wok('record_accelerator_decision', { uid: ac.uid, estado: 'Aplicada', source: 'Correo de confirmación del 20/12', verified: d(0) })).changed, []);   // idempotente
  assert.equal((await wok('update_accelerator', { uid: ac.uid, followup: { type: 'Correo', text: 'Preguntaron por el deck' } })).accelerator.log.length, 1);
  await wno('update_accelerator', { uid: ac.uid, followup: { type: 'Inventado', text: 'x' } }, /followup/);
  const la = await wok('list_accelerators', { estado: 'Aplicada' }); const mine = la.accelerators.find(x => x.uid === ac.uid); assert.equal(mine.decisions.length, 1); assert(mine.decisions[0].source && mine.program == 'Programa Ficticio');
  assert.equal(L.length, nL);   // no se creó ni borró ningún contacto
  assert(LOG.every(x => x[0] === 'agente-mcp') && LOG.length >= 12);                                                              // quedó en el registro de cambios del CRM
  assert(!all.join().includes('local-test-key'), 'la llave interna salió en una respuesta');
  // sin contraseña del CRM no hay MCP
  const pw = process.env.CRM_PASSWORD; delete process.env.CRM_PASSWORD; assert.equal((await call('POST', '/oauth/register', {}, { redirect_uris: [REDIR] })).code, 503); assert.equal((await rpc(at, 'ping')).code, 401); process.env.CRM_PASSWORD = pw;
  console.log('mcp OK (' + tools.length + ' de lectura + ' + wl.slice(15).length + ' de edición; el token de read-only no escribe; ' + queries.length + ' consultas hasta aquí)');
})().catch(e => { console.error(e); process.exit(1); });
