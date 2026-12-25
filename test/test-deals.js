// node test/test-deals.js  (/api/deals para la llave de agente; base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const leads = new Map([[1, { id: 1, name: 'Ana Ficticia' }], [2, { id: 2, name: 'Bruno Ficticio' }]]), rec = new Map(), logs = [];
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (q.startsWith("select uid, data from records where kind = 'deal'")) return [...rec.values()].filter(r => r.kind === 'deal');
  if (q.startsWith("select data from records where uid = 'main'")) return rec.has('main') ? [rec.get('main')] : [];
  if (q.startsWith('select data from leads where')) return leads.has(p[0]) ? [{ data: leads.get(p[0]) }] : [];
  if (q.startsWith("insert into records (uid, kind, data) values ($1, 'deal'")) { rec.set(p[0], { uid: p[0], kind: 'deal', data: JSON.parse(p[1]) }); return []; }
  if (q.startsWith('update records set data = data || $3::jsonb')) { const r = rec.get(p[0]); if (!r || r.kind !== 'deal' || JSON.stringify(r.data) !== JSON.stringify(JSON.parse(p[1]))) return []; Object.assign(r.data, JSON.parse(p[2])); return [{ uid: p[0] }]; }
  if (q.startsWith('insert into log')) { logs.push(JSON.parse(p[2])); return []; }
  assert(!/^(update|delete|insert into) .*leads/.test(q), 'escritura en leads');
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out; await h({ method, url, headers, body }, { writeHead: c => { code = c; }, end: b => { out = String(b); } }); return { code, json: () => JSON.parse(out) }; };
(async () => {
  const cookie = async pw => { let hd; await h({ method: 'POST', url: '/login', headers: {}, body: { password: pw } }, { writeHead: (c, x) => { hd = x; }, end: () => {} }); return { cookie: hd['Set-Cookie'].split(';')[0] }; };
  const own = await cookie('local-test-password'), bot = await cookie('local-agent-password'), key = { authorization: 'Bearer local-test-key' };
  // permisos: solo la llave
  for (const [m, u, b] of [['GET', '/api/deals'], ['POST', '/api/deals', { contact: 1, name: 'x' }], ['PATCH', '/api/deals/deal-0001', { notes: 'x' }]]) {
    assert.equal((await call(m, u, {}, b)).code, 401); assert.equal((await call(m, u, own, b)).code, 403); assert.equal((await call(m, u, bot, b)).code, 403); assert.equal((await call(m, u, { authorization: 'Bearer mala' }, b)).code, 401);
  }
  assert.equal((await call('DELETE', '/api/deals/deal-0001', key)).code, 405);
  // crear
  const mk = b => call('POST', '/api/deals', key, b);
  assert.equal((await mk({ contact: 99, name: 'Piloto' })).code, 404);                                 // contacto inexistente
  assert.equal((await mk({ name: 'Sin contacto' })).code, 400); assert.equal((await mk({ contact: '1', name: 'x' })).code, 400); assert.equal((await mk({ contact: 1 })).code, 400);
  for (const extra of ['valor', 'prob', 'cierre_est', 'moneda', 'valor_final', 'cierre_fecha', 'owner', 'uid', 'kind', 'motivo']) assert.equal((await mk({ contact: 1, name: 'Piloto', [extra]: '1' })).code, 400, extra);   // no inventa valor, probabilidad ni cierre
  assert.equal(rec.size, 0);
  assert.equal((await mk({ contact: 1, name: 'Piloto', etapa: 'Ganado' })).code, 403); assert.equal((await mk({ contact: 1, name: 'Piloto', etapa: 'Perdido' })).code, 403);
  assert.equal((await mk({ contact: 1, name: 'Piloto', etapa: 'Inventada' })).code, 400); assert.equal((await mk({ contact: 1, name: 'Piloto', nextdate: '18/12/2026' })).code, 400);
  const c1 = await mk({ contact: 1, name: ' Piloto con Ana ', notes: 'Pidió demo', next: 'Enviar propuesta', nextdate: '2026-12-30' }); assert.equal(c1.code, 201);
  const d1 = c1.json(); assert.match(d1.uid, /^deal-[0-9a-f]{12}$/); assert.equal(d1.etapa, 'Prospecto'); assert.equal(d1.name, 'Piloto con Ana'); assert.equal(d1.moneda, 'USD');
  for (const k of ['valor', 'prob', 'cierre_est', 'valor_final']) assert(!(k in rec.get(d1.uid).data), k);   // nada inventado
  const dup = await mk({ contact: 1, name: 'Otra distinta' }); assert.equal(dup.code, 409); assert.equal(dup.json().uid, d1.uid); assert.equal(rec.size, 1);   // duplicado
  assert.equal((await mk({ contact: 2, name: 'Piloto con Bruno', etapa: 'Discovery' })).code, 201);
  // leer
  assert.equal((await call('GET', '/api/deals', key)).json().deals.length, 2); assert.equal((await call('GET', '/api/deals?contact=2', key)).json().deals.length, 1); assert.equal((await call('GET', '/api/deals?etapa=Discovery', key)).json().deals[0].name, 'Piloto con Bruno');
  assert.equal((await call('GET', '/api/deals/' + d1.uid, key)).json().name, 'Piloto con Ana'); assert.equal((await call('GET', '/api/deals/nada-0000', key)).code, 404);
  // actualizar
  const pt = (b, u = d1.uid) => call('PATCH', '/api/deals/' + u, key, b);
  assert.equal((await pt({ name: 'Renombrada' })).code, 400); assert.equal((await pt({ valor: '9000' })).code, 400); assert.equal((await pt({ contact: 2 })).code, 400); assert.equal((await pt({ prob: '90' })).code, 400); assert.equal((await pt({})).code, 400); assert.equal((await pt([])).code, 400);
  assert.equal((await pt({ etapa: 'Inventada' })).code, 400); assert.equal((await pt({ nextdate: 'mañana' })).code, 400); assert.equal((await pt({ notes: 5 })).code, 400);
  assert.equal((await pt({ notes: 'x' }, 'nada-0000')).code, 404);
  assert.equal((await pt({ etapa: 'Ganado' })).code, 403); assert.equal((await pt({ etapa: 'Perdido' })).code, 403); assert.equal(rec.get(d1.uid).data.etapa, 'Prospecto');   // cierre: solo la persona dueña
  assert.equal((await pt({ etapa: 'Calificado', next: 'Llamar el lunes', nextdate: '2027-01-04' })).code, 200);
  assert.deepEqual([rec.get(d1.uid).data.etapa, rec.get(d1.uid).data.next, rec.get(d1.uid).data.nextdate], ['Calificado', 'Llamar el lunes', '2027-01-04']);
  assert.equal((await pt({ etapa: 'Calificado' })).code, 200);                                         // idempotente
  assert.equal((await pt({ etapa: 'Contactado' })).code, 409); assert.equal(rec.get(d1.uid).data.etapa, 'Calificado');   // no retrocede
  // notas: conserva lo que escribió la persona dueña
  assert.equal((await pt({ notes: 'Segunda nota' })).code, 200); const n = rec.get(d1.uid).data.notes; assert(n.startsWith('Pidió demo\n\n[agente ') && n.endsWith('] Segunda nota'));
  assert.equal((await pt({ notes: 'Segunda nota' })).code, 200); assert.equal(rec.get(d1.uid).data.notes, n);   // repetir no duplica
  assert.equal((await pt({ notes: 'Pidió demo' })).code, 200); assert.equal(rec.get(d1.uid).data.notes, n);     // lo ya escrito no se repite
  // historial, qué cambió, quién lo hizo
  assert.equal((await pt({ followup: { type: 'Inventado', text: 'x' } })).code, 400); const fu = await pt({ followup: { type: 'Llamada', text: 'Confirmó interés' } }, d1.uid); assert.equal(fu.code, 200); assert.deepEqual(fu.json().changed, ['followup']); assert.equal(rec.get(d1.uid).data.log.length, 1);
  assert.deepEqual((await pt({ followup: { type: 'Llamada', text: 'Confirmó interés' } })).json().changed, []); assert.equal(rec.get(d1.uid).data.log.length, 1);   // idempotente
  const vm = await call('PATCH', '/api/deals/' + d1.uid, { ...key, 'x-via': 'mcp' }, { next: 'Enviar contrato' }); assert.equal(vm.json().last_by, 'agente-mcp'); assert(logs.some(l => l.deal === d1.uid && l.changed.includes('next')));
  // decisiones de la persona dueña: valor, probabilidad y cierre intactos; si ella cierra, el agente no toca
  Object.assign(rec.get(d1.uid).data, { valor: 5000, prob: 60, cierre_est: '2027-02-01', owner: 'Pedro' });
  assert.equal((await pt({ etapa: 'Negociación' })).code, 200); const dd = rec.get(d1.uid).data; assert.deepEqual([dd.valor, dd.prob, dd.cierre_est, dd.owner], [5000, 60, '2027-02-01', 'Pedro']);
  rec.get(d1.uid).data.etapa = 'Ganado';
  assert.equal((await pt({ notes: 'tarde' })).code, 403); assert.equal((await pt({ etapa: 'Negociación' })).code, 403);
  // contacto nuevo con la anterior cerrada: se puede abrir otra oportunidad
  assert.equal((await mk({ contact: 1, name: 'Segunda venta' })).code, 201);
  // etapas configuradas por la persona dueña
  rec.set('main', { uid: 'main', kind: 'config', data: { stages: ['A', 'B', 'Ganado', 'Perdido'] } });
  assert.equal((await mk({ contact: 2, name: 'x' })).code, 409); assert.equal((await call('PATCH', '/api/deals/' + [...rec.keys()].find(k => rec.get(k).data.name === 'Piloto con Bruno'), key, { etapa: 'Negociación' })).code, 400);   // ya no es una etapa válida
  assert(logs.length >= 4 && logs.every(l => !('valor' in l)));
  console.log('deals OK');
})().catch(e => { console.error(e); process.exit(1); });
