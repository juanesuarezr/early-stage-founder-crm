// node test/test-accels.js  (/api/accelerators para la llave de agente; base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const rec = new Map(), logs = [], ds = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (q.startsWith("select uid, data from records where kind = 'accel'")) return [...rec.values()].filter(r => r.kind === 'accel');
  if (q.startsWith("select data from records where uid = 'main'")) return rec.has('main') ? [rec.get('main')] : [];
  if (q.startsWith("insert into records (uid, kind, data) values ($1, 'accel'")) { rec.set(p[0], { uid: p[0], kind: 'accel', data: JSON.parse(p[1]) }); return []; }
  if (q.startsWith('update records set data = data || $3::jsonb')) { const r = rec.get(p[0]); if (!r || r.kind !== 'accel' || JSON.stringify(r.data) !== JSON.stringify(JSON.parse(p[1]))) return []; Object.assign(r.data, JSON.parse(p[2])); return [{ uid: p[0] }]; }
  if (q.startsWith('insert into log')) { logs.push([p[0], p[1], JSON.parse(p[2])]); return []; }
  assert(!/^(update|delete|insert into) .*(leads|interviews)/.test(q), 'escritura ajena');
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out; await h({ method, url, headers, body }, { writeHead: c => { code = c; }, end: b => { out = String(b); } }); return { code, json: () => JSON.parse(out) }; };
(async () => {
  const cookie = async pw => { let hd; await h({ method: 'POST', url: '/login', headers: {}, body: { password: pw } }, { writeHead: (c, x) => { hd = x; }, end: () => {} }); return { cookie: hd['Set-Cookie'].split(';')[0] }; };
  const own = await cookie('local-test-password'), bot = await cookie('local-agent-password'), key = { authorization: 'Bearer local-test-key' }, mcp = { ...key, 'x-via': 'mcp' };
  for (const [m, u, b] of [['GET', '/api/accelerators'], ['POST', '/api/accelerators', { name: 'x' }], ['PATCH', '/api/accelerators/accel-0001', { notes: 'x' }]]) {
    assert.equal((await call(m, u, {}, b)).code, 401); assert.equal((await call(m, u, own, b)).code, 403); assert.equal((await call(m, u, bot, b)).code, 403); assert.equal((await call(m, u, { authorization: 'Bearer mala' }, b)).code, 401);
  }
  assert.equal((await call('DELETE', '/api/accelerators/accel-0001', key)).code, 405);            // no se borra
  const mk = (b, w = key) => call('POST', '/api/accelerators', w, b), pt = (u, b, w = key) => call('PATCH', '/api/accelerators/' + u, w, b);
  // crear
  assert.equal((await mk({})).code, 400); assert.equal((await mk({ name: '  ' })).code, 400);
  for (const [k, v] of [['investment', '100k'], ['terms', '7%'], ['confidence', 'Alta'], ['checklist', 'x'], ['decisions', 'x'], ['web', 'x'], ['uid', 'x'], ['last_by', 'x'], ['log', 'x']]) assert.equal((await mk({ name: 'Programa', [k]: v })).code, 400, k);
  assert.equal((await mk({ name: 'Programa', deadline: '1/2/27' })).code, 400); assert.equal((await mk({ name: 'Programa', estado: 'Inventado' })).code, 400); assert.equal(rec.size, 0);
  assert.equal((await mk({ name: 'Programa', estado: 'Aceptada' })).code, 400);                                                   // un estado sin fuente no se presupone
  assert.equal((await mk({ name: 'Programa', estado: 'Aceptada', source: 'correo', verified: ds(2) })).code, 400);                // verificación futura
  const c1 = await mk({ name: ' Programa Ficticio ', cohorts: 'Verano 2027', loc: 'Remoto', applied: ds(-2), deadline: ds(20), source: 'https://ejemplo.test/p', verified: ds(0), notes: 'Pide deck', next: 'Preparar deck', nextdate: ds(3) });
  assert.equal(c1.code, 201); const a1 = c1.json(); assert.match(a1.uid, /^accel-[0-9a-f]{12}$/); assert.equal(a1.estado, 'Por investigar'); assert.equal(a1.name, 'Programa Ficticio'); assert.equal(a1.last_by, 'agente');
  assert(a1.checklist.length >= 1 && a1.checklist.every(x => x.done === false)); for (const k of ['investment', 'terms', 'confidence', 'decisions']) assert(!(k in a1), k);
  assert(a1.notes.startsWith('[agente ') && a1.notes.endsWith('] Pide deck'));
  // duplicados: programa + cohorte
  const dup = await mk({ name: 'programa  ficticio'.replace('  ', ' '), cohorts: ' verano 2027 ' }); assert.equal(dup.code, 409); assert.equal(dup.json().uid, a1.uid); assert.equal(rec.size, 1);
  assert.equal((await mk({ name: 'Programa Ficticio', cohorts: 'Invierno 2028' })).code, 201);                                     // otra cohorte
  assert.equal((await mk({ name: 'PROGRAMA FICTICIO', cohorts: 'Verano 2027' })).code, 409);
  // leer
  assert.equal((await call('GET', '/api/accelerators', key)).json().total, 2); assert.equal((await call('GET', '/api/accelerators?q=invierno', key)).json().accelerators.length, 1); assert.equal((await call('GET', '/api/accelerators/' + a1.uid, key)).json().loc, 'Remoto'); assert.equal((await call('GET', '/api/accelerators/nada-0000', key)).code, 404);
  // actualizar: parcial, sin pisar
  assert.equal((await pt(a1.uid, {})).code, 400); assert.equal((await pt(a1.uid, { name: 'Otro' })).code, 400); assert.equal((await pt(a1.uid, { investment: '1' })).code, 400); assert.equal((await pt('nada-0000', { notes: 'x' })).code, 404);
  const u1 = await pt(a1.uid, { next: 'Enviar aplicación', nextdate: ds(6), notes: 'Segunda nota' }); assert.equal(u1.code, 200); assert.deepEqual(u1.json().changed.sort(), ['next', 'nextdate', 'notes']);
  const d1 = rec.get(a1.uid).data; assert.equal(d1.loc, 'Remoto'); assert.equal(d1.deadline, ds(20)); assert.equal(d1.cohorts, 'Verano 2027'); assert(d1.notes.includes('Pide deck') && d1.notes.endsWith('] Segunda nota'));   // lo que no se pasa queda igual
  const n1 = d1.notes; assert.deepEqual((await pt(a1.uid, { next: 'Enviar aplicación', notes: 'Segunda nota' })).json().changed, []); assert.equal(rec.get(a1.uid).data.notes, n1);   // idempotente
  // estado: fuente + verificación, historial, quién lo hizo
  assert.equal((await pt(a1.uid, { estado: 'Aplicada' })).code, 400); assert.equal((await pt(a1.uid, { estado: 'Aplicada', source: 'ok' })).code, 400); assert.equal((await pt(a1.uid, { estado: 'Aplicada', source: 'correo del 20/12' })).code, 400);
  assert.equal((await pt(a1.uid, { estado: 'Aplicada', source: 'correo del 20/12', verified: '20/12/2026' })).code, 400); assert.equal((await pt(a1.uid, { estado: 'Inventado', source: 'correo', verified: ds(0) })).code, 400);
  assert.equal(rec.get(a1.uid).data.estado, 'Por investigar');
  const s1 = await pt(a1.uid, { estado: 'Aplicada', source: 'Correo de confirmación 20/12', verified: ds(0) }, mcp); assert.equal(s1.code, 200); assert.equal(s1.json().estado, 'Aplicada'); assert.equal(s1.json().last_by, 'agente-mcp');
  assert.deepEqual(rec.get(a1.uid).data.decisions.map(x => [x.estado, x.source, x.by]), [['Aplicada', 'Correo de confirmación 20/12', 'agente-mcp']]);
  assert.deepEqual((await pt(a1.uid, { estado: 'Aplicada', source: 'Correo de confirmación 20/12', verified: ds(0) })).json().changed.filter(k => k == 'estado' || k == 'decisions'), []);   // mismo estado: no se repite la decisión
  assert.equal(rec.get(a1.uid).data.decisions.length, 1);
  assert.equal((await pt(a1.uid, { estado: 'Entrevista', source: 'Invitación del programa', verified: ds(-1) })).code, 200); assert.equal(rec.get(a1.uid).data.decisions.length, 2);
  // historial de seguimientos
  assert.equal((await pt(a1.uid, { followup: { type: 'Inventado', text: 'x' } })).code, 400); assert.equal((await pt(a1.uid, { followup: { type: 'Correo', text: ' ' } })).code, 400); assert.equal((await pt(a1.uid, { followup: 'x' })).code, 400);
  assert.equal((await pt(a1.uid, { followup: { type: 'Correo', text: 'Preguntaron por el deck' } })).code, 200); assert.equal((await pt(a1.uid, { followup: { type: 'Correo', text: 'Preguntaron por el deck' } })).json().changed.length, 0); assert.equal(rec.get(a1.uid).data.log.length, 1);
  // auditoría y alcance
  assert(logs.length >= 4 && logs.every(l => l[0] === 'agente' || l[0] === 'agente-mcp') && logs.some(l => l[0] === 'agente-mcp') && logs.some(l => l[2].estado)); assert(rec.get(a1.uid).data.investment === undefined);
  assert.equal(rec.size, 2);
  console.log('aceleradoras OK');
})().catch(e => { console.error(e); process.exit(1); });
