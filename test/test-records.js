// node test/test-records.js  (módulos Founder OS: registros, permisos, encuesta pública; base falsa en memoria)
const assert = require('assert'), path = require('path'), Module = require('module');
const ROOT = require('path').join(__dirname, '..');
const leads = [{ id: 1, data: { id: 1, name: 'Ana Ficticia', company: 'Acme' } }], snap = JSON.stringify(leads), rec = new Map();
const load = Module._load;
Module._load = (n, ...a) => n !== '@neondatabase/serverless' ? load(n, ...a) : { neon: () => ({ query: async (q, p) => {
  if (q.startsWith("select uid, kind, data from records where kind <> 'secret'")) return [...rec.values()].filter(r => r.kind !== 'secret');
  if (q.startsWith('select uid, kind, data from records where kind = $1')) return [...rec.values()].filter(r => r.kind === p[0]);
  if (q.startsWith('select uid, kind, data from records where')) return rec.has(p[0]) ? [rec.get(p[0])] : [];
  if (q.startsWith('select uid, kind, data from records')) return [...rec.values()];
  if (q.startsWith('select count(*)')) return [{ n: [...rec.values()].filter(r => r.kind === p[0] && r.data.survey === p[1]).length }];
  if (q.startsWith('select data from leads order')) return leads;
  if (q.startsWith('select data from leads where')) return leads.filter(l => l.id === p[0]);
  if (q.startsWith('insert into records')) { const o = rec.get(p[0]); if (q.includes('do nothing') && o) return []; rec.set(p[0], { uid: p[0], kind: p[1], data: { ...(q.includes('do nothing') ? {} : o?.data), ...JSON.parse(p[2]) } }); return []; }
  if (q.startsWith('update records set data = data ||')) { const o = rec.get(p[0]), c = o?.data.contact == null ? '' : String(o.data.contact); if (!o || o.kind !== 'resp' || ![ '', p[2] ].includes(c)) return []; Object.assign(o.data, JSON.parse(p[1])); return [{ uid: p[0] }]; }
  if (q.startsWith('delete from records')) { rec.delete(p[0]); return []; }
  assert(!/^(update|delete|insert into) .*leads/.test(q), 'escritura en leads');
  return [];
} }) };
Object.assign(process.env, { DATABASE_URL: 'mock://test', CRM_PASSWORD: 'local-test-password', CRM_API_KEY: 'local-test-key', CRM_AGENT_PASSWORD: 'local-agent-password' });
const h = require(path.join(ROOT, 'api/index.js'));
const call = async (method, url, headers = {}, body) => { let code, out, hd; await h({ method, url, headers, body }, { writeHead: (c, x) => { code = c; hd = x; }, end: b => { out = String(b); } }); return { code, out, hd, json: () => JSON.parse(out) }; };
(async () => {
  const cookie = async pw => ({ cookie: (await call('POST', '/login', {}, { password: pw })).hd['Set-Cookie'].split(';')[0] });
  const own = await cookie('local-test-password'), bot = await cookie('local-agent-password'), key = { authorization: 'Bearer local-test-key' };
  const put = (uid, kind, data, who = own) => call('POST', '/api/records', who, { uid, kind, data });
  assert.equal((await call('GET', '/api/records')).code, 401);
  assert.equal((await put('deal-0001', 'deal', { name: 'x' }, bot)).code, 403);            // el agente de pantalla no escribe
  assert.equal((await put('deal-0001', 'nope', { name: 'x' })).code, 400);                  // tipo desconocido
  assert.equal((await put('deal-0001', 'deal', { name: 'Piloto Acme', etapa: 'Prospecto', valor: 1000, contact: 1 })).code, 200);
  assert.equal((await put('deal-0002', 'deal', { name: 'Sin contacto', contact: 99 })).code, 400); // contacto inexistente
  assert.equal((await put('deal-0001', 'deal', { etapa: 'Discovery' })).code, 200);        // actualización parcial no pisa
  assert.equal(rec.get('deal-0001').data.name, 'Piloto Acme'); assert.equal(rec.get('deal-0001').data.etapa, 'Discovery');
  assert.equal((await put('deal-0001', 'event', { name: 'y' })).code, 400);                 // un registro no cambia de tipo
  assert.equal((await put('cof-0001', 'cofounder', { name: 'Candidato Ficticio' })).code, 200);
  assert.equal((await put('cfg-main', 'config', { x: 1 })).code, 400);                      // ajustes: solo uid main
  assert.equal((await put('main', 'config', { goal_dp: 7 })).code, 200);
  assert.deepEqual((await call('GET', '/api/records', own)).json().rows.map(r => r.kind).sort(), ['cofounder', 'config', 'deal']);
  assert.deepEqual((await call('GET', '/api/records', bot)).json().rows.map(r => r.kind), ['deal']);   // lo sensible no lo ve el agente
  assert.deepEqual((await call('GET', '/api/records', key)).json().rows.map(r => r.kind).sort(), ['cofounder', 'config', 'deal']);   // la llave del agente ve lo mismo que la persona dueña
  assert.equal((await put('cof-0002', 'cofounder', { name: 'Escrito por el agente' }, key)).code, 200); assert.equal((await call('POST', '/api/records', key, { uid: 'cof-0002', kind: 'cofounder', remove: true })).code, 200);
  assert.equal((await call('GET', '/api/me', own)).json().role, 'owner'); assert.equal((await call('GET', '/api/me', bot)).json().role, 'agent');
  assert.equal((await call('GET', '/api/export', bot)).code, 403); assert.equal((await call('GET', '/api/export', key)).code, 200); const ex = (await call('GET', '/api/export', own)).json(); assert.equal(ex.leads.length, 1); assert.equal(ex.records.length, 3);
  // encuesta pública
  const sv = { name: 'Encuesta ficticia', desc: 'd', estado: 'Activa', consent: 'Usaremos tus respuestas solo para investigación de la empresa.', questions: [{ id: 'a1', t: '¿Qué pasó?', type: 'parrafo', req: true }, { id: 'b2', t: 'Frecuencia', type: 'unica', opts: ['Diaria', 'Semanal'] }, { id: 'c3', t: 'Herramientas', type: 'multiple', opts: ['X', 'Y'] }] };
  assert.equal((await put('surv-0001', 'survey', sv)).code, 200);
  const pg = await call('GET', '/s/surv-0001'); assert.equal(pg.code, 200); assert(pg.out.includes('Encuesta ficticia')); assert(!/Ana Ficticia|local-test/.test(pg.out));   // sin datos de contactos ni secretos
  assert.equal((await call('GET', '/s/nada-0000')).code, 404);
  const post = body => call('POST', '/api/survey-response', {}, { uid: 'surv-0001', ...body });
  assert.equal((await post({ consent: false, answers: { a1: 'x' } })).code, 400);          // sin consentimiento no se guarda
  assert.equal((await post({ consent: true, answers: {} })).code, 400);                     // obligatoria
  assert.equal((await post({ consent: true, answers: { a1: 'x', b2: 'Nunca' } })).code, 400); // opción inventada
  assert.equal((await post({ consent: true, answers: { a1: 'Un caso real', b2: 'Semanal', c3: ['X'], zz: 'inventada' } })).code, 200);
  const saved = [...rec.values()].find(r => r.kind === 'resp').data; assert.deepEqual(saved.answers, { a1: 'Un caso real', b2: 'Semanal', c3: ['X'] }); assert.equal(saved.consent, true);
  assert.equal((await put('surv-0001', 'survey', { name: 'x' }, own)).code, 200);
  assert.equal((await call('POST', '/api/records', own, { uid: 'surv-0001', kind: 'survey', remove: true })).code, 409);   // con respuestas: archivar
  await put('surv-0001', 'survey', { estado: 'Cerrada' }); assert.equal((await call('GET', '/s/surv-0001')).code, 404);   // cerrada: no recibe
  assert.equal((await call('POST', '/api/records', own, { uid: 'deal-0001', kind: 'deal', remove: true })).code, 200);
  // vincular respuesta -> contacto (solo llave de agente, solo {contact})
  const ruid = [...rec.values()].find(r => r.kind === 'resp').uid, lk = (u, b, w = key) => call('PATCH', '/api/survey-responses/' + u + '/contact', w, b), before = JSON.stringify(rec.get(ruid).data);
  assert.equal((await lk(ruid, { contact: 1 }, {})).code, 401);                              // sin credenciales
  assert.equal((await lk(ruid, { contact: 1 }, own)).code, 403); assert.equal((await lk(ruid, { contact: 1 }, bot)).code, 403);   // cookies: no
  assert.equal((await lk(ruid, { contact: 1 }, { authorization: 'Bearer otra' })).code, 401);
  assert.equal((await call('POST', '/api/survey-responses/' + ruid + '/contact', key, { contact: 1 })).code, 405);
  for (const b of [{}, { contact: '1' }, { contact: 1.5 }, { contact: true }, { contact: null }, { contact: [1] }, { contact: 1, consent: false }, { contact: 1, answers: { a1: 'x' } }, { contact: 1, survey: 'otra' }, { answers: {} }, [1], 5]) assert.equal((await lk(ruid, b)).code, 400, JSON.stringify(b));   // nada fuera de alcance
  assert.equal(JSON.stringify(rec.get(ruid).data), before);                                  // los rechazos no tocan nada
  assert.equal((await lk(ruid, { contact: 99 })).code, 404);                                 // contacto inexistente
  assert.equal((await lk('nada-0000', { contact: 1 })).code, 404);                           // respuesta inexistente
  assert.equal((await lk('deal-0001', { contact: 1 })).code, 404);                           // existe pero no es una respuesta
  assert.equal((await lk(ruid, { contact: 1 })).code, 200); assert.equal(rec.get(ruid).data.contact, 1);
  assert.equal((await lk(ruid, { contact: 1 })).code, 200);                                  // idempotente
  const after = rec.get(ruid).data; assert.deepEqual(after.answers, { a1: 'Un caso real', b2: 'Semanal', c3: ['X'] }); assert.equal(after.consent, true); assert.equal(after.survey, 'surv-0001');   // el resto intacto
  leads.push({ id: 2, data: { id: 2, name: 'Otro Ficticio' } });
  assert.equal((await lk(ruid, { contact: 2 })).code, 409); assert.equal(rec.get(ruid).data.contact, 1);   // vinculada a otro: no se pisa
  leads.pop();
  // enlaces iCal: secretos de solo escritura
  const URL1 = 'https://calendar.google.com/calendar/ical/ana%40ejemplo.com/private-abc123def/basic.ics';
  assert.equal((await put('ical-0001', 'secret', { name: 'Personal', url: 'https://evil.example/x.ics' })).code, 400);
  assert.equal((await put('ical-0001', 'secret', { name: 'Personal' })).code, 400);                      // nuevo sin enlace
  assert.equal((await put('ical-0001', 'secret', { name: 'Personal', url: URL1, color: 'rojo' })).code, 400);
  assert.equal((await put('ical-0001', 'secret', { name: 'Personal', url: URL1, color: '#3f4ed8', extra: 'x' }, bot)).code, 403);
  assert.equal((await put('ical-0001', 'secret', { name: 'Personal', url: URL1, color: '#3f4ed8', extra: 'x' })).code, 200);
  assert.equal(rec.get('ical-0001').data.extra, undefined);
  const g = (await call('GET', '/api/records', own)).out; assert(!g.includes('private-abc123def') && !g.includes('calendar.google.com'), 'la URL no debe salir'); assert(g.includes('"saved":true'));
  assert(!(await call('GET', '/api/records', bot)).out.includes('ical-0001'));
  assert(!(await call('GET', '/api/export', own)).out.includes('private-abc123def'));
  assert.equal((await put('ical-0001', 'secret', { name: 'Renombrado' })).code, 200); assert.equal(rec.get('ical-0001').data.url, URL1);   // renombrar no pierde el enlace
  assert.equal((await call('GET', '/api/ical', bot)).code, 403);
  const realFetch = global.fetch; let hit;
  global.fetch = async u => { hit = u; return { status: 200, text: async () => 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:z\nDTSTART:20261219T150000Z\nDTEND:20261219T160000Z\nSUMMARY:Ficticio\nEND:VEVENT\nEND:VCALENDAR' }; };
  const ic = (await call('GET', '/api/ical?tz=America/Bogota', own)); global.fetch = realFetch; assert.equal(hit, URL1);
  assert(!ic.out.includes('private-abc123def')); const cal = ic.json().cals[0]; assert.equal(cal.name, 'Renombrado'); assert(cal.events.length <= 1);
  global.fetch = async () => ({ status: 404 }); const bad = (await call('GET', '/api/ical', own)).json().cals[0]; global.fetch = realFetch; assert(bad.error && !bad.events.length);
  assert.equal(JSON.stringify(leads), snap);
  console.log('registros OK');
})().catch(e => { console.error(e); process.exit(1); });
