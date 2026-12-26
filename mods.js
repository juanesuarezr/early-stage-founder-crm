// Founder OS: modules on a single records table (/api/records). Each module is configuration + a shared engine;
// calendar, sales board, surveys and settings have their own view. Nothing is sent by itself; nothing is invented.
(() => { // IIFE: does not clash with app.html's global names
const MODTABS = ['Seguimientos', 'Comparar entrevistas', 'Calendario', 'Encuestas', 'Pipeline comercial', 'Cofundadores', 'Proveedores', 'Aceleradoras', 'Networking', 'Eventos', 'Configuración'];
const KIND = { Calendario: 'event', Encuestas: 'survey', 'Pipeline comercial': 'deal', Cofundadores: 'cofounder', 'Proveedores': 'provider', Aceleradoras: 'accel', Networking: 'net', Eventos: 'evt' };
const DEF = { name: '', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, datefmt: 'iso', qlang: 'es', goal_interviews: 50, goal_dp: 5, remind: '30',
  stages: ['Prospecto', 'Contactado', 'Discovery', 'Calificado', 'Propuesta o piloto', 'Negociación', 'Ganado', 'Perdido'],
  meet: ['Entrevista de discovery', 'Reunión con design partner', 'Reunión con cofundador', 'Proveedor', 'Inversionista', 'Aceleradora', 'Networking', 'Evento', 'Otra'],
  cofQs: ['¿Qué construiste de principio a fin y qué decisiones técnicas fueron tuyas?', '¿Qué sabes de nuestro sector y cómo lo aprendiste?', '¿Cómo manejas la calidad y los errores cuando hay clientes usando el producto?', '¿Cuánto tiempo puedes dedicar y desde cuándo?', '¿Qué esperas de equity, rol y salario en esta etapa?', '¿Cómo resuelves un desacuerdo técnico fuerte con un cofundador?', '¿Qué te haría dejar esto?', '¿Dónde vives y puedes trabajar de forma remota o presencial?'],
  accelList: ['Resumen de la empresa', 'Problema y solución', 'Equipo', 'Tracción (solo lo verificable)', 'Demo o video', 'Deck', 'Cap table'] };
let ICAL = { cals: [], at: 0, busy: false }, EXT = {}, REC = [], CFG = { ...DEF }, ME = 'owner', mq = {}, mw = null, mt = null, mu = null, mErr = '';

// ---------- Calendars (read-only, iCal links stored on the server) ----------
const secrets = () => recs('secret');
async function icalLoad(force) {
  if (!secrets().length) { ICAL.cals = []; return; }
  if (ICAL.busy || (!force && ICAL.at && Date.now() - ICAL.at < 6e5)) return; ICAL.busy = true; if (force && tab == 'Calendario') modDraw('Calendario');
  const r = await fetch('/api/ical?tz=' + encodeURIComponent(CFG.tz)).catch(() => null); ICAL.busy = false; ICAL.at = Date.now();
  ICAL.cals = r?.ok ? (await r.json()).cals : secrets().map(s => ({ uid: s.uid, name: s.data.name, color: s.data.color, events: [], error: 'No se pudo consultar el servidor' }));
  if (!$('md').classList.contains('on')) view();
}
const nrm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let TW = {};
const httpsUrl = s => { const u = (String(s || '').match(/https:\/\/[^\s<>"']+/) || [''])[0]; return u.replace(/[.,;)]+$/, ''); };
const joinBtn = (u, big) => u ? `<a class="btn ${big ? '' : 's'}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:16px 0 24px;text-decoration:none">Unirse a la reunión</a>` : '';
const extEvents = () => { syncCheck(); EXT = {}; TW = {}; const mine = live('event').filter(r => r.data.contact); return ICAL.cals.flatMap((c, ci) => (Q('Calendario').hide || []).includes(c.uid) ? [] : c.events.filter(e => { const tw = mine.find(r => r.data.date == e.date && (r.data.start || '') == (e.start || '') && nrm(r.data.name) == nrm(e.title)); if (tw && e.meet) TW[tw.uid] = e.meet; return !tw; }).map((e, i) => (EXT['x:' + ci + ':' + i] = { uid: 'x:' + ci + ':' + i, kind: 'ext', data: { name: e.title, date: e.date, start: e.start || '', end: e.end || '', tipo: c.name, estado: 'Google · solo lectura', ext: ci, place: e.loc, meet: e.meet || '' } }))); };
function extPanel(u) {
  const d = EXT[u]?.data; if (!d) return; mw = null;
  $('md').innerHTML = `<div class="row" style="justify-content:space-between"><h2 class="dh">${esc(d.name)}</h2><button type="button" class="btn s g" data-mclose>Cerrar</button></div><p><b>${fd(d.date)}</b> ${d.start ? esc(d.start) + (d.end ? ' – ' + esc(d.end) : '') : 'Todo el día'}</p>${joinBtn(d.meet, 1)}${d.place && !httpsUrl(d.place) ? `<p>${esc(d.place)}</p>` : ''}<p class="mu">Calendario: ${esc(d.tipo)}. Viene de Google Calendar en solo lectura: edítalo allí. Aquí no se puede cambiar ni borrar.</p>`;
  $('md').classList.add('on');
}

// ---------- data ----------
const uuid = () => crypto.randomUUID(), recs = k => REC.filter(r => r.kind == k), live = k => recs(k).filter(r => !r.data.archived), byId = u => REC.find(r => r.uid == u);
const calSoon = () => { const a = today(), b = addDays(a, 7); return live('event').filter(r => ['Planeado', 'Confirmado'].includes(r.data.estado) && r.data.date >= a && r.data.date <= b).length + ICAL.cals.reduce((n, c) => n + c.events.filter(e => e.date >= a && e.date <= b).length, 0); };
const modCount = t => t == 'Configuración' ? '' : t == 'Seguimientos' ? S.leads.filter(l => l.next).length : t == 'Calendario' ? calSoon() : t == 'Comparar entrevistas' ? (typeof IV != 'undefined' ? civ().length : 0) : live(KIND[t]).length;
const fd = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return CFG.datefmt == 'dmy' ? `${d}/${m}/${y}` : CFG.datefmt == 'mdy' ? `${m}/${d}/${y}` : s; };
const ctoSum = d => { const l = d.contact && get(d.contact), x = l && ivText(l); return x ? (x.summary || x.pains || '') : ''; };
const lname = id => { const l = get(id); return l ? l.name || l.company || '#' + id : ''; };
const lopt = l => `${l.name || l.company || 'Sin nombre'}${l.company && l.name ? ' · ' + l.company : ''} (#${l.id})`;
const lparse = v => { const m = /\(#(\d+)\)\s*$/.exec(v || ''); return m ? +m[1] : ''; };
const money = (n, c) => (+n || 0).toLocaleString('en-US') + ' ' + (c || 'USD');
const ago = d => d ? Math.floor((Date.now() - new Date(d)) / 864e5) : null;
const opts = (L, v, blank) => (blank === undefined ? '' : `<option value="">${blank}</option>`) + L.map(o => `<option ${o == v ? 'selected' : ''}>${esc(o)}</option>`).join('');


// ---------- starter templates: the CRM is built from scratch your way ----------
const TEMPLATES = {
  discovery: { name: 'Descubrir qué necesitan tus clientes', desc: 'Entrevistas de descubrimiento con guion y rúbrica 0–3. Es el guion por defecto.', set: {} },
  ventas: { name: 'Vender a empresas (B2B)', desc: 'Calificar prospectos, entender la decisión de compra y avanzar un pipeline.', set: { goal_interviews: 30, goal_dp: 3, pilotRefs: { today: 'q01', owner: 'q02', cost: 'q03' },
    qs: ['¿Cómo resuelves hoy este problema y quién lo hace?', '¿Quién participa en la decisión de compra?', '¿Qué presupuesto o rango tienes pensado para esto?', '¿Qué tendría que pasar para decidir en los próximos 30 días?', '¿Qué alternativas estás evaluando?', '¿Qué te preocupa o te frena?', '¿Para cuándo necesitas tenerlo funcionando?', '¿Quién más debería estar en la próxima conversación?'],
    fu: ['¿Qué pasó la última vez que compraron algo parecido?', '¿Qué necesitan ver en una prueba para decir que sí?', '¿Hay requisitos legales, de seguridad o de compras que debamos conocer?'] } },
  inversion: { name: 'Levantar inversión', desc: 'Conversaciones con inversionistas: qué buscan, cómo deciden y a quién más conocer.', set: { goal_interviews: 40, goal_dp: 3,
    qs: ['¿En qué etapas y sectores inviertes?', '¿Qué tamaño de cheque sueles hacer?', '¿Qué necesitas ver en una startup antes de invertir?', '¿Cómo es tu proceso y cuánto suele tardar?', '¿Qué te frenaría en una empresa como la nuestra?', '¿Qué métricas miras primero?', '¿A quién más deberíamos conocer?'],
    fu: ['¿Qué te hizo decir que no la última vez?', '¿Inviertes como líder o sigues a otros?', '¿Cómo apoyas a las empresas después de invertir?'] } },
  blanco: { name: 'En blanco', desc: 'Tres preguntas de ejemplo para que escribas las tuyas en Configuración.', set: { qs: ['Cuéntame sobre tu situación actual.', '¿Cuál es tu mayor reto hoy?', '¿Qué esperarías de una buena solución?'], fu: [] } },
};
function onboardCard(n) {
  if (typeof CFG === 'undefined' || CFG.onboarded || n > 0 || ME != 'owner') return '';
  return `<section class="box" style="margin:12px 0 16px;border-color:var(--acc)"><h2 style="margin:0 0 4px">Arma tu CRM a tu medida</h2><p class="mu" style="margin:0 0 14px">Elige un punto de partida. Todo se puede cambiar después en Configuración: guion de entrevistas, rúbrica, etapas, metas y nombre.</p>
<div class="f" style="max-width:360px;margin:0 0 14px"><label for="ob_n">Nombre de tu empresa o proyecto</label><input id="ob_n" maxlength="40" autocomplete="off" placeholder="Ej. Acme"></div>
<div class="grid">${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="box" style="text-align:left;cursor:pointer;margin:0" data-tpl="${k}"><b>${esc(t.name)}</b><br><span class="mu">${esc(t.desc)}</span></button>`).join('')}</div></section>`;
}
// ---------- custom sections: each person defines their own (name, states, fields) ----------
const RESERVED = () => new Set([...MODTABS, 'Todos', 'Resumen', 'Preguntas', 'Validación', 'Customer Discovery', 'Design Partners', 'Candidatos', 'Interviews', 'Inversionistas', 'Fundraising', 'Evaluación de candidatos', 'Pipeline comercial'].map(x => x.toLowerCase()));
const FT = { texto: 'text', 'párrafo': 'area', parrafo: 'area', 'número': 'num', numero: 'num', fecha: 'date', enlace: 'url', lista: 'sel' }, FTL = { text: 'texto', area: 'párrafo', num: 'número', date: 'fecha', url: 'enlace', sel: 'lista' };
let CUSTOM = [];
function applyCollections() {
  for (const n of CUSTOM) { delete MOD[n]; delete KIND[n]; const i = MODTABS.indexOf(n); if (i >= 0) MODTABS.splice(i, 1); }
  CUSTOM = []; const seen = RESERVED();
  for (const c of Array.isArray(CFG.collections) ? CFG.collections.slice(0, 12) : []) {
    if (!c || !/^x-[a-z0-9]{3,10}$/.test(c.id) || typeof c.name != 'string' || !c.name.trim() || seen.has(c.name.toLowerCase())) continue; seen.add(c.name.toLowerCase());
    const F = (c.fields || []).slice(0, 15).filter(f => f && f.k && f.l && FTL[f.t]).map(f => f.t == 'sel' ? SEL(f.k, f.l, ['', ...(f.o || [])]) : ({ text: T, area: A, num: N, date: D, url: U }[f.t])(f.k, f.l));
    MOD[c.name] = { kind: c.id, noun: c.noun || 'registro', st: c.states?.length ? c.states : ['Nuevo', 'En curso', 'Hecho'], log: ['Nota', 'Llamada', 'Correo', 'Reunión'], help: c.help || `Sección propia: ${c.name}.`,
      cols: [['name', 'Nombre'], ['estado', 'Estado'], ...F.filter(f => f.t != 'area').slice(0, 3).map(f => [f.k, f.l])], filters: [['estado', 'Estado']], fields: [T('name', 'Nombre', { req: 1 }), ...(c.contact === false ? [] : [C]), ...F] };
    KIND[c.name] = c.id; MODTABS.push(c.name); CUSTOM.push(c.name);
  }
}
window.modCustom = () => CUSTOM;
window.onboardCard = onboardCard; Object.defineProperty(window, 'CFG', { get: () => CFG, configurable: true });
async function modLoad() {
  const [r, me] = await Promise.all([fetch('/api/records').catch(() => null), fetch('/api/me').catch(() => null)]);
  if (r?.ok) { REC = (await r.json()).rows; CFG = { ...DEF, ...(byId('main')?.data || {}) }; METAS.entrevistas = +CFG.goal_interviews || 50; const okL = a => Array.isArray(a) && a.length >= 1 && a.length <= 30 && a.every(x => typeof x == 'string' && x.trim()); if (!window.QS0) window.QS0 = [...IQ]; if (okL(CFG.qs)) { IQ.length = 0; IQ.push(...CFG.qs); } const custom = okL(CFG.qs) && JSON.stringify(CFG.qs) != JSON.stringify(window.QS0); window.Pilot?.setRefs(custom ? (CFG.pilotRefs || {}) : null); if (okL(CFG.fu)) { IF.length = 0; IF.push(...CFG.fu); }
    window.IRUBX = Array.isArray(CFG.rubric) && CFG.rubric.every(r => Array.isArray(r) && r.length == 4 && r.every(x => typeof x == 'string' && x)) ? IQ.map((_, n) => CFG.rubric[n] || RUB0) : null; METAS.dp = +CFG.goal_dp || 5; }
  if (me?.ok) ME = (await me.json()).role;
  applyCollections();
  if (S.leads.length || tab == 'Resumen' || CUSTOM.includes(tab)) view();
  icalLoad();
}
async function recPut(uid, kind, data) {
  const i = REC.findIndex(r => r.uid == uid); if (i < 0) REC.push({ uid, kind, data: { ...data } }); else REC[i].data = { ...REC[i].data, ...data };
  const r = await fetch('/api/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid, kind, data }) }).catch(() => null);
  if (r?.ok) return true;
  toast((r && (await r.json().catch(() => ({}))).error) || (r?.status == 401 ? 'Sesión vencida: entra de nuevo' : 'No se guardó')); await modLoad(); return false;
}
async function recDel(uid, kind) {
  const r = await fetch('/api/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid, kind, remove: true }) }).catch(() => null);
  if (r?.ok) { REC = REC.filter(x => x.uid != uid); return true; }
  toast((r && (await r.json().catch(() => ({}))).error) || 'No se pudo eliminar'); return false;
}

// ---------- module definitions ----------
const T = (k, l, o = {}) => ({ k, l, t: 'text', ...o }), A = (k, l, o = {}) => ({ k, l, t: 'area', w: 1, ...o }), SEL = (k, l, o_, o = {}) => ({ k, l, t: 'sel', o: o_, ...o }), D = (k, l, o = {}) => ({ k, l, t: 'date', ...o }), N = (k, l, o = {}) => ({ k, l, t: 'num', ...o }), U = (k, l, o = {}) => ({ k, l, t: 'url', ...o }), C = { k: 'contact', l: 'Contacto vinculado', t: 'contact' };
const EVAL = ['No evaluado', 'Débil', 'Medio', 'Fuerte'], CRIT = ['Experiencia técnica', 'Conocimiento del sector', 'Construir y operar producto', 'Experiencia en startups', 'Visión y motivación', 'Comunicación, confianza y desacuerdos', 'Disponibilidad y situación actual'];
const ALTO = ['No evaluado', 'Alto', 'Medio', 'Bajo'];
const dueTag = (d, soon = 14) => { if (!d) return ''; const n = Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n < 0 ? `<span class="tag due">vencida ${fd(d)}</span>` : n <= soon ? `<span class="tag dir">en ${n} d · ${fd(d)}</span>` : `<span class="mu">${fd(d)}</span>`; };
const lastLog = d => (d.log || []).map(x => x.at).sort().at(-1);
const MOD = {
  Seguimientos: { tasks: 1, help: 'Lo que tienes que hacer, por fecha. Vencidos primero. «Hecho» quita la fecha de seguimiento; «+3 días» la pospone desde hoy.' },
  Cofundadores: { kind: 'cofounder', noun: 'candidato', st: ['Identificado', 'Por contactar', 'Contactado', 'Respondió', 'Primera conversación', 'En evaluación', 'Finalista', 'Descartado', 'Pausado'], cmp: 1, log: ['Entrevista', 'Referencia', 'Ejercicio técnico', 'Mensaje', 'Reunión', 'Decisión', 'Nota'], private: 1,
    help: 'Evaluación de los candidatos que ya entrevistaste: resumen de cada uno y comparación lado a lado con los mismos criterios. Privado: solo la cuenta principal lo ve. Las evaluaciones son cualitativas; no deciden por ti.',
    cols: [['name', 'Candidato'], ['estado', 'Estado'], ['sum', 'Resumen de la entrevista', d => { const s = ctoSum(d); return s ? esc(s.length > 170 ? s.slice(0, 170) + '…' : s) : '<span class="mu">Sin resumen</span>'; }], ['loc', 'Ubicación'], ['eval', 'Evaluación', d => { const n = CRIT.filter((c, i) => d['c' + i] && d['c' + i] != 'No evaluado').length, f = CRIT.filter((c, i) => d['c' + i] == 'Fuerte').length; return n ? `${f} fuertes · ${n} de ${CRIT.length} evaluados` : '<span class="mu">Sin evaluar</span>'; }], ['nextdate', 'Próximo paso', d => d.next ? esc(d.next) + ' ' + dueTag(d.nextdate, 3) : '']],
    filters: [['estado', 'Estado']],
    fields: [T('name', 'Nombre', { req: 1 }), C, T('loc', 'Ubicación'), U('linkedin', 'LinkedIn'), T('email', 'Correo'), T('disp', 'Disponibilidad'), A('exp', 'Perfil y experiencia'), A('fort', 'Fortalezas'), A('riesgos', 'Áreas de riesgo'), T('equity', 'Expectativas (equity, rol, salario)', { w: 1 }), ...CRIT.map((c, i) => SEL('c' + i, c, EVAL)), N('score', 'Puntuación opcional 0–10 (no decide nada)', { min: 0, max: 10 }), A('refs', 'Referencias (quién, qué dijo, cuándo)'), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción'), A('notes', 'Notas')] },
  'Proveedores': { kind: 'provider', noun: 'proveedor', st: ['Por investigar', 'Identificado', 'Contacto pendiente', 'Contactado', 'Conversación activa', 'Due diligence', 'Integración en evaluación', 'Descartado', 'Pausado'], cmp: 1, log: ['Nota', 'Correo', 'Llamada', 'Reunión', 'Documento recibido'], datos: 1,
    help: 'Proveedores y herramientas que evalúas (infraestructura, legal, finanzas, datos…). Lo confirmado lleva fuente y fecha; lo demás queda como hipótesis.',
    cols: [['name', 'Proveedor'], ['estado', 'Estado'], ['cat', 'Categoría'], ['fit', 'Ajuste para tu empresa'], ['dat', 'Datos', d => { const L = d.datos || []; return L.length ? `${L.filter(x => x.estado == 'Confirmado').length} confirmados · ${L.filter(x => x.estado != 'Confirmado').length} hipótesis` : '<span class="mu">Sin datos</span>'; }]],
    filters: [['estado', 'Estado'], ['cat', 'Categoría']],
    fields: [T('name', 'Organización', { req: 1 }), C, SEL('cat', 'Categoría', ['', 'Infraestructura y nube', 'Pagos y banca', 'Legal y cumplimiento', 'Contabilidad y finanzas', 'Datos y analítica', 'Marketing y ventas', 'Herramienta de producto', 'Seguros', 'Otro']), U('web', 'Sitio web'), T('countries', 'Países soportados'), T('currencies', 'Monedas soportadas'), T('clients', 'Tipo de cliente'), T('apis', 'APIs disponibles'), T('sandbox', 'Sandbox (qué se verificó)'), T('sla', 'SLA y soporte'), T('limits', 'Límites y restricciones'), A('onboarding', 'Requisitos de onboarding'), A('pricing', 'Precios y fees (si se conocen)'), SEL('fit', 'Ajuste para tu empresa', ALTO), SEL('effort', 'Esfuerzo de integración', ALTO), SEL('dep', 'Riesgo de dependencia', ALTO), U('doc', 'Enlace a documentos'), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción'), A('notes', 'Notas')] },
  Aceleradoras: { kind: 'accel', noun: 'programa', st: ['Por investigar', 'Elegible', 'Preparando aplicación', 'Aplicada', 'Entrevista', 'Aceptada', 'Rechazada', 'Retirada', 'Pausada'], log: ['Nota', 'Correo', 'Pregunta recibida', 'Respuesta enviada', 'Entrevista'], accel: 1,
    help: 'Programas, grants y venture programs. Solo se guarda lo que verificas: cada término lleva su fuente y fecha de verificación.',
    cols: [['name', 'Programa'], ['estado', 'Estado'], ['deadline', 'Fecha límite', d => d.deadline ? dueTag(d.deadline) : '<span class="mu">Sin fecha</span>'], ['next', 'Próxima acción', d => d.next ? esc(d.next) + ' ' + dueTag(d.nextdate, 3) : '<span class="mu">Sin acción</span>'], ['req', 'Checklist', d => { const k = d.checklist || []; return k.length ? `${k.filter(x => x.done).length} de ${k.length}` : '<span class="mu">—</span>'; }]],
    filters: [['estado', 'Estado'], ['loc', 'Ubicación'], ['stage', 'Etapa'], ['deadline', 'Fecha límite', ['Vencidas', 'Próximos 14 días', 'Próximos 30 días']]],
    pred: { deadline: (d, v) => { const n = d.deadline ? Math.round((new Date(d.deadline + 'T12:00') - new Date(today() + 'T12:00')) / 864e5) : null; return n !== null && (v == 'Vencidas' ? n < 0 : n >= 0 && n <= (v == 'Próximos 14 días' ? 14 : 30)); } },
    fields: [T('name', 'Programa', { req: 1 }), C, U('web', 'Sitio web'), T('loc', 'Ubicación'), T('focus', 'Enfoque'), T('stage', 'Etapa aceptada'), T('sectors', 'Sectores'), T('investment', 'Inversión'), T('terms', 'Términos (equity, condiciones)'), T('duration', 'Duración'), T('mode', 'Modalidad'), T('cohorts', 'Cohortes'), D('deadline', 'Fecha límite de aplicación'), A('requirements', 'Requisitos'), T('source', 'Fuente de la información'), D('verified', 'Fecha de verificación'), SEL('confidence', 'Confianza en la información', ['No evaluado', 'Alta', 'Media', 'Baja']), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción'), A('notes', 'Notas')] },
  Networking: { kind: 'net', noun: 'relación', st: ['Identificado', 'Por contactar', 'Contacto iniciado', 'Conversando', 'Reunión agendada', 'Relación activa', 'Pausa', 'Cerrado'], log: ['Solicitud de LinkedIn', 'Mensaje', 'Correo', 'Llamada', 'Reunión', 'Introducción', 'Evento', 'Otro'],
    help: 'Relaciones profesionales (mentores, inversionistas, clientes potenciales, comunidad). Organiza el trabajo; no envía mensajes ni invitaciones por ti.',
    cols: [['name', 'Persona'], ['estado', 'Estado'], ['city', 'Ciudad'], ['last', 'Última interacción', d => { const l = lastLog(d); return l ? `${fd(l.slice(0, 10))} <span class="mu">(hace ${ago(l)} d)</span>` : '<span class="mu">Sin interacciones</span>'; }], ['nextdate', 'Próxima acción', d => d.next ? esc(d.next) + ' ' + dueTag(d.nextdate, 3) : '']],
    filters: [['estado', 'Estado'], ['city', 'Ciudad'], ['industry', 'Industria'], ['relation', 'Relación'], ['due', 'Seguimiento', ['Vencido']]],
    pred: { due: d => d.nextdate && d.nextdate < today() },
    fields: [T('name', 'Nombre', { req: 1 }), C, T('org', 'Empresa'), T('role', 'Rol'), T('city', 'Ciudad'), T('industry', 'Industria'), SEL('relation', 'Tipo de relación', ['', 'Inversionista', 'Founder', 'Experto', 'Cliente potencial', 'Aliado', 'Otro']), U('linkedin', 'LinkedIn'), A('met', 'Cómo nos conocimos'), A('topics', 'Temas de interés y contexto'), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción'), A('notes', 'Notas')] },
  Eventos: { kind: 'evt', noun: 'evento', st: ['Por investigar', 'Interesante', 'Inscripción pendiente', 'Inscrito', 'Asistí', 'No asistí', 'Cancelado', 'Archivado'], evt: 1,
    help: 'Tus eventos profesionales. Aquí registras los que te interesan; no busca eventos por internet.',
    cols: [['name', 'Evento'], ['estado', 'Estado'], ['start', 'Fecha', d => d.start ? (d.start < today() && !['Asistí', 'No asistí', 'Cancelado', 'Archivado'].includes(d.estado) ? `<span class="tag due">pasó ${fd(d.start)}</span>` : dueTag(d.start, 30)) : ''], ['city', 'Ciudad'], ['price', 'Costo']],
    filters: [['estado', 'Estado'], ['city', 'Ciudad'], ['topics', 'Tema'], ['when', 'Fecha', ['Próximos', 'Pasados']]],
    pred: { when: (d, v) => d.start && (v == 'Próximos' ? d.start >= today() : d.start < today()), topics: (d, v) => (d.topics || '').split(',').map(x => x.trim()).includes(v) },
    fields: [T('name', 'Nombre', { req: 1 }), T('organizer', 'Organizador'), SEL('type', 'Tipo', ['', 'Conferencia', 'Meetup', 'Demo day', 'Workshop', 'Cena', 'Otro']), T('city', 'Ciudad'), T('place', 'Lugar'), D('start', 'Fecha de inicio'), D('end', 'Fecha de fin'), T('tz', 'Zona horaria'), U('web', 'Sitio web'), T('price', 'Precio / costo'), D('reg_deadline', 'Fecha límite de inscripción'), T('topics', 'Temas (separados por coma)'), A('desc', 'Descripción'), A('who', 'Asistentes relevantes'), { k: 'contacts', l: 'Contactos vinculados', t: 'contacts' }, A('why', 'Motivo para asistir'), A('after', 'Notas y contactos conocidos después de asistir'), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción')] },
};
const ESTADOS_EV = ['Planeado', 'Confirmado', 'Realizado', 'Cancelado', 'No asistió'], ETAPAS_CIERRE = ['Ganado', 'Perdido'], ORIGEN = ['', 'Customer Discovery', 'Design partner', 'Networking', 'Referido', 'Evento', 'Outbound', 'Otro'];
MOD['Pipeline comercial'] = { kind: 'deal', noun: 'oportunidad', deal: 1, log: ['Reunión', 'Llamada', 'Correo', 'Nota', 'Tarea'], filters: [['etapa', 'Etapa'], ['origin', 'Origen'], ['owner', 'Responsable'], ['month', 'Cierre estimado (mes)']],
  help: 'Oportunidades de producto o servicio. Las inversiones se gestionan en Fundraising; aquí solo clientes.',
  pred: { month: (d, v) => (d.cierre_est || '').slice(0, 7) == v } };
MOD['Comparar entrevistas'] = { kind: 'none', cmpiv: 1, help: 'Todas tus entrevistas, una fila por persona, con lo más importante de cada una. Pulsa el nombre para abrir la entrevista completa. El puntaje solo cuenta lo que tú confirmas.' };
MOD.Calendario = { kind: 'event', noun: 'evento', cal: 1, help: 'Reuniones y tareas. Los recordatorios se guardan y aparecen aquí dentro; el CRM no envía notificaciones. Los calendarios de Google conectados son de solo lectura.' };
MOD.Encuestas = { kind: 'survey', noun: 'encuesta', survey: 1, help: 'Diseña la encuesta, compártela con el enlace público y revisa las respuestas. Una respuesta de encuesta no cuenta como entrevista.' };

// ---------- filter state and view utilities ----------
const Q = t => mq[t] ||= { q: '', f: {}, v: '', all: false, sel: [] };
const stOf = (t, d) => t == 'Pipeline comercial' ? d.etapa : d.estado;
const facet = (t, k) => [...new Set(live(KIND[t]).map(r => r.data[k]).filter(Boolean))].sort();
const matches = (t, r) => { const m = MOD[t], q = Q(t), d = r.data; if (q.q && !JSON.stringify([d.name, d.company, d.org, d.notes, d.city, d.loc, d.next, d.contact ? lname(d.contact) : '']).toLowerCase().includes(q.q.toLowerCase())) return false;
  return (m.filters || []).every(([k]) => { const v = q.f[k]; if (!v) return true; if (m.pred?.[k]) return m.pred[k](d, v); return (k == 'estado' ? d.estado : d[k]) == v; }); };
const head = (t, extra = '') => `<div class="row" style="justify-content:space-between;align-items:flex-start;margin:6px 0 14px"><p class="mu" style="max-width:640px;margin:0">${esc(MOD[t].help)}</p><div class="row">${extra}</div></div>`;
const recOf = (t, uid) => REC.find(r => r.uid == uid && r.kind == KIND[t]);

// ---------- main drawing ----------
function modDraw(t) {
  const m = MOD[t] || {}; let h; fillLeads(); if (t == 'Calendario') icalLoad();
  if (t == 'Configuración') h = cfgView();
  else if (m.tasks) h = tasksView();
  else if (m.cmpiv) h = cmpIvView();
  else if (m.cal) h = calView();
  else if (m.survey) h = surveyView();
  else h = listView(t);
  $('mod').innerHTML = h; const g = $('tgb'); if (g) g.scrollTop = 7 * HPX;
}
function listView(t) {
  const m = MOD[t], q = Q(t), all = live(KIND[t]), L = all.filter(r => matches(t, r)), arch = recs(KIND[t]).filter(r => r.data.archived).length;
  const stages = t == 'Pipeline comercial' ? CFG.stages : m.st, board = m.deal && (q.v || 'tablero') == 'tablero';
  const filt = `<div class="bar" style="padding:0 0 12px"><input data-mq="q" aria-label="Buscar" placeholder="Buscar…" value="${esc(q.q)}">${(m.filters || []).map(([k, l, o]) => `<select data-mf="${k}" aria-label="${l}"><option value="">${l}: todos</option>${(o || (k == 'estado' ? m.st : k == 'etapa' ? stages : facet(t, k))).map(x => `<option ${q.f[k] == x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`).join('')}${m.deal ? `<select data-mf="month" hidden></select>` : ''}${arch ? `<label class="mu"><input type="checkbox" data-mq="all" ${q.all ? 'checked' : ''}> Ver archivados (${arch})</label>` : ''}</div>`;
  const btns = `${m.deal ? `<button class="btn g" data-mv="${board ? 'tabla' : 'tablero'}">${board ? 'Ver tabla' : 'Ver tablero'}</button>` : ''}${t == 'Cofundadores' ? '<button class="btn g" data-cofimp>Traer entrevistados de Candidatos</button>' : ''}${m.cmp ? `<button class="btn g" data-mcmp>Comparar${q.sel.length ? ' (' + q.sel.length + ')' : ''}</button>` : ''}<button class="btn" data-mnew>+ ${m.deal ? 'Nueva oportunidad' : 'Nuevo ' + m.noun}</button>`;
  let body;
  if (q.cmp && m.cmp) body = cmpView(t);
  else if (board) body = boardView(t, L);
  else {
    const rows = (q.all ? recs(KIND[t]) : L).filter(r => !q.all || matches(t, r));
    const cols = m.deal ? [['name', 'Oportunidad', d => `<div class="nm">${esc(d.name)}</div><div class="mu">${esc(d.company || '')}${d.contact ? ' · ' + esc(lname(d.contact)) : ''}</div>`], ['etapa', 'Etapa'], ['valor', 'Valor', d => d.valor ? money(d.valor, d.moneda) : ''], ['prob', 'Prob.', d => d.prob !== undefined && d.prob !== '' ? d.prob + '%' : ''], ['cierre_est', 'Cierre estimado', d => fd(d.cierre_est)], ['next', 'Próximo paso', d => d.next ? esc(d.next) + ' ' + dueTag(d.nextdate, 3) : '']] : m.cols;
    body = rows.length ? `<table><thead><tr>${m.cmp ? '<th><span class="sr">Comparar</span>' : ''}${cols.map(c => `<th>${c[1]}`).join('')}</tr></thead><tbody>${rows.map(r => `<tr tabindex="0" data-mopen="${t}|${r.uid}">${m.cmp ? `<td><input type="checkbox" data-msel="${r.uid}" ${q.sel.includes(r.uid) ? 'checked' : ''} aria-label="Elegir para comparar"></td>` : ''}${cols.map(c => `<td>${c[2] ? c[2](r.data, r) : c[0] == 'name' ? `<div class="nm">${esc(r.data.name)}</div>${r.data.contact ? `<div class="mu">${esc(lname(r.data.contact))}</div>` : ''}` : esc(r.data[c[0]] ?? '')}${r.data.archived && c[0] == 'name' ? ' <span class="tag">archivado</span>' : ''}</td>`).join('')}`).join('</tr>')}</tbody></table>`
      : `<div class="empty">${all.length ? 'Nada coincide con los filtros.' : `Todavía no hay ${m.noun}s. <br><br><button class="btn" data-mnew>Crear ${m.noun == 'oportunidad' ? 'la primera oportunidad' : 'el primero'}</button>`}</div>`;
  }
  return head(t, btns) + (m.deal ? dealTotals(all) : '') + (m.cof ? '' : '') + (t == 'Cofundadores' ? qsBox() : '') + (m.accel ? bankBox() : '') + filt + body;
}
const dealTotals = all => { const open = all.filter(r => !ETAPAS_CIERRE.includes(r.data.etapa)), cur = [...new Set(open.map(r => r.data.moneda || 'USD'))];
  return `<div class="kpis" style="margin-top:0">${cur.length ? cur.map(c => { const L = open.filter(r => (r.data.moneda || 'USD') == c); return `<div class="kpi"><div class="sub">Abiertas · ${c}</div><b>${money(L.reduce((s, r) => s + (+r.data.valor || 0), 0), c)}</b><div class="mu">${L.length} oportunidades · ponderado ${money(Math.round(L.reduce((s, r) => s + (+r.data.valor || 0) * (+r.data.prob || 0) / 100, 0)), c)}${L.some(r => r.data.prob === undefined || r.data.prob === '') ? ` (${L.filter(r => r.data.prob === undefined || r.data.prob === '').length} sin probabilidad cuentan 0)` : ''}</div></div>`; }).join('') : '<div class="kpi"><div class="sub">Abiertas</div><b>0</b><div class="mu">Sin oportunidades abiertas</div></div>'}<div class="kpi"><div class="sub">Cómo se calcula</div><div class="mu" style="margin-top:8px">Total = suma del valor de las abiertas (todas menos Ganado y Perdido). Ponderado = valor × la probabilidad que tú asignas a cada una. Cada moneda va por separado.</div></div></div>`; };
function boardView(t, L) {
  return `<div class="board">${CFG.stages.map(s => { const C = L.filter(r => r.data.etapa == s); return `<section class="col" aria-label="${esc(s)}"><h3>${esc(s)} <b>${C.length}</b></h3>${C.map(r => { const d = r.data; return `<article class="card"><button class="lnk" data-mopen="${t}|${r.uid}"><b>${esc(d.name)}</b><span class="mu">${esc(d.company || '')}${d.contact ? ' · ' + esc(lname(d.contact)) : ''}</span>${d.valor ? `<span>${money(d.valor, d.moneda)}${d.prob !== undefined && d.prob !== '' ? ' · ' + d.prob + '%' : ''}</span>` : ''}${d.next ? `<span class="mu">${esc(d.next)} ${d.nextdate ? fd(d.nextdate) : ''}</span>` : ''}</button><select data-mmove="${r.uid}" aria-label="Mover ${esc(d.name)} a otra etapa">${CFG.stages.map(x => `<option ${x == s ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></article>`; }).join('') || '<p class="mu">—</p>'}</section>`; }).join('')}</div>`;
}
function cmpView(t) {
  const m = MOD[t], q = Q(t), all = live(KIND[t]), L = q.sel.length ? all.filter(r => q.sel.includes(r.uid)) : t == 'Proveedores' ? all : [];
  const rows = t == 'Cofundadores' ? [['Estado', d => d.estado], ['Resumen de la entrevista', ctoSum], ['Ubicación', d => d.loc], ['Disponibilidad', d => d.disp], ['Expectativas', d => d.equity], ...CRIT.map((c, i) => [c, d => d['c' + i] || 'No evaluado']), ['Puntuación (opcional)', d => d.score], ['Fortalezas', d => d.fort], ['Áreas de riesgo', d => d.riesgos]]
    : [['Estado', d => d.estado], ['Categoría', d => d.cat], ['Países', d => d.countries], ['Monedas', d => d.currencies], ['APIs', d => d.apis], ['Sandbox', d => d.sandbox], ['SLA y settlement', d => d.sla], ['Límites', d => d.limits], ['Ajuste', d => d.fit], ['Esfuerzo de integración', d => d.effort], ['Riesgo de dependencia', d => d.dep], ['Datos confirmados', d => (d.datos || []).filter(x => x.estado == 'Confirmado').map(x => `${x.campo}: ${x.valor}`).join('; ')], ['Hipótesis por verificar', d => (d.datos || []).filter(x => x.estado != 'Confirmado').map(x => `${x.campo}: ${x.valor}`).join('; ')]];
  return `<div class="row" style="margin-bottom:10px"><button class="btn g" data-mcmp>← Volver a la lista</button></div>` + (L.length < 2 && t == 'Cofundadores' ? '<div class="empty">Elige al menos 2 candidatos con las casillas de la lista.</div>' : L.length ? `<table><thead><tr><th>Criterio${L.map(r => `<th>${esc(r.data.name)}`).join('')}</tr></thead><tbody>${rows.map(([l, f]) => `<tr><td><b>${l}</b>${L.map(r => `<td>${esc(f(r.data) ?? '') || '<span class="mu">—</span>'}`).join('')}</tr>`).join('')}</tbody></table>` : '<div class="empty">No hay proveedores todavía.</div>');
}
const qsBox = () => `<details class="box" style="margin-bottom:14px"><summary><b>Preguntas para entrevistas de cofundador</b> <span class="mu">editables · una por línea</span></summary><div class="f"><textarea data-cfg="cofQs" rows="8" aria-label="Preguntas para entrevistas de cofundador">${esc(CFG.cofQs.join('\n'))}</textarea></div><button class="btn s" data-cfgsave="cofQs">Guardar preguntas</button></details>`;
const bankBox = () => { const B = live('answer'); return `<details class="box" style="margin-bottom:14px"><summary><b>Banco de borradores de respuestas</b> <span class="mu">${B.length} guardados · al insertarlos en un programa se copian</span></summary>${B.map(r => `<div class="li" style="cursor:default"><span><b>${esc(r.data.q)}</b><br><span class="mu">${esc((r.data.a || '').slice(0, 160))}</span></span><span><button class="btn s g" data-bedit="${r.uid}">Editar</button> <button class="btn s g" data-bdel="${r.uid}">Quitar</button></span></div>`).join('') || '<p class="mu">Aún no hay borradores. Guarda aquí respuestas que se repiten entre aplicaciones.</p>'}<div class="f"><label for="bq">Pregunta</label><input id="bq" maxlength="300"></div><div class="f"><label for="ba">Respuesta</label><textarea id="ba" rows="4"></textarea></div><button class="btn s" data-bsave>Guardar en el banco</button></details>`; };

// ---------- calendar ----------
const evTime = d => (d.start || '').trim(), addDays = (s, n) => { const x = new Date(s + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const monday = s => { const x = new Date(s + 'T12:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const evAt = d => new Date(d.date + 'T' + (d.start || '09:00'));
const reminders = () => live('event').filter(r => r.data.remind && ['Planeado', 'Confirmado'].includes(r.data.estado) && r.data.date && (() => { const t = evAt(r.data) - Date.now(); return t > 0 && t <= r.data.remind * 6e4; })());
const overdue = () => live('event').filter(r => ['Planeado', 'Confirmado'].includes(r.data.estado) && r.data.date && (r.data.end || r.data.start ? new Date(r.data.date + 'T' + (r.data.end || r.data.start)) : new Date(r.data.date + 'T23:59')) < new Date());
function calView() {
  const q = Q('Calendario'); q.v ||= matchMedia('(max-width:700px)').matches ? 'agenda' : 'semana'; q.d ||= today(); const f = r => (!q.tipo || r.data.tipo == q.tipo) && (!q.estado || r.data.estado == q.estado) && (!q.c || String(r.data.contact) == String(q.c) || (r.data.contacts || []).includes(+q.c));
  const E = [...live('event'), ...extEvents()].filter(f), day = s => E.filter(r => r.data.date == s).sort((a, b) => (evTime(a.data)).localeCompare(evTime(b.data)));
  const ti = r => { if (r.kind == 'ext') return 'xc' + r.data.ext; const i = [...CFG.meet, 'Tarea'].indexOf(r.data.tipo); return 't' + (i < 0 ? 8 : i); };
  const chip = r => `<button class="ev ${ti(r)} ${r.data.estado == 'Cancelado' || r.data.estado == 'No asistió' ? 'x' : r.data.estado == 'Realizado' ? 'ok' : ''}" data-mopen="Calendario|${r.uid}" title="${SYNC[r.uid] ? (SYNC[r.uid].k == 'moved' ? 'Cambió en Google · ' : 'Ya no está en Google · ') : ''}${esc(r.data.name)} · ${esc(r.data.tipo)} · ${esc(r.data.estado)}">${SYNC[r.uid] ? '⚠ ' : ''}${evTime(r.data) ? '<b>' + esc(evTime(r.data)) + '</b> ' : ''}${esc(r.data.name)}</button>`;
  const cell = (s, all) => { const D = day(s); return (all ? D : D.slice(0, 3)).map(chip).join('') + (!all && D.length > 3 ? `<button class="more" data-cday="${s}">${D.length - 3} más</button>` : ''); };
  let body;
  if (q.v == 'mes') { const f1 = monday(q.d.slice(0, 8) + '01'), cells = Array.from({ length: 42 }, (_, i) => addDays(f1, i)), mm = q.d.slice(5, 7);
    body = `<div class="cal">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(x => `<div class="ch">${x}</div>`).join('')}${cells.map(s => `<div class="cd ${s.slice(5, 7) != mm ? 'out' : ''} ${s == today() ? 'now' : ''}"><button class="dn" data-mnew="${s}" aria-label="Nuevo evento el ${fd(s)}">${+s.slice(8)}</button>${cell(s)}</div>`).join('')}</div>`; }
  else if (q.v == 'semana') body = weekGrid(E.filter(r => r.data.date), monday(q.d), ti, chip);
  else { const U = E.filter(r => r.data.date >= today()).sort((a, b) => (a.data.date + evTime(a.data)).localeCompare(b.data.date + evTime(b.data))), dd = [...new Set(U.map(r => r.data.date))];
    body = dd.length ? dd.map(s => `<div class="box" style="margin-bottom:10px"><h2>${fd(s)}${s == today() ? ' · hoy' : ''}</h2>${U.filter(r => r.data.date == s).map(r => `<button class="li" data-mopen="Calendario|${r.uid}"><span><b>${esc(evTime(r.data) || 'Todo el día')}</b> ${esc(r.data.name)} <span class="tag">${esc(r.data.tipo)}</span>${r.data.contact ? ' <span class="mu">' + esc(lname(r.data.contact)) + '</span>' : ''}</span>${SYNC[r.uid] ? `<span class="tag due">${SYNC[r.uid].k == 'moved' ? 'Cambió en Google' : 'Ya no está en Google'}</span> ` : ''}<span class="tag ${r.data.estado == 'Confirmado' ? 'dir' : ''}">${esc(r.data.estado)}</span></button>`).join('')}</div>`).join('') : `<div class="empty">No hay eventos próximos.<br><br><button class="btn" data-mnew>Crear el primer evento</button></div>`; }
  const rem = reminders(), od = overdue(), title = q.v == 'mes' ? new Date(q.d + 'T12:00').toLocaleDateString('es', { month: 'long', year: 'numeric' }) : q.v == 'semana' ? (() => { const a = new Date(monday(q.d) + 'T12:00'), z = new Date(addDays(monday(q.d), 6) + 'T12:00'), f = (x, y) => x.toLocaleDateString('es', { day: 'numeric', ...(y ? { month: 'short' } : {}) }); return `${f(a, a.getMonth() != z.getMonth())} – ${f(z, 1)} ${z.getFullYear()}`; })() : 'Próximos eventos';
  const css = `<style>${ICAL.cals.map((c, i) => `.xc${i}{--c:${/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#3f4ed8'}}`).join('')}</style>`, hid = q.hide || [];
  const gstat = !secrets().length ? 'Google Calendar: sin calendarios conectados. Conéctalos en Configuración (solo lectura).' : ICAL.busy ? 'Google Calendar: actualizando…' : ICAL.cals.map(c => c.error ? `${esc(c.name)}: ${esc(c.error)}` : `${esc(c.name)}: ${c.events.length} eventos`).join(' · ') + (ICAL.at ? ` · actualizado ${new Date(ICAL.at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}` : '');
  return css + head('Calendario', `<button class="btn" data-mnew>+ Evento</button>`) + (rem.length ? `<div class="box" style="border-color:var(--ink);margin-bottom:12px"><b>Recordatorios</b>${rem.map(r => `<button class="li" data-mopen="Calendario|${r.uid}"><span>${esc(r.data.name)} · ${esc(evTime(r.data))}</span><span class="mu">en ${Math.max(1, Math.round((evAt(r.data) - Date.now()) / 6e4))} min</span></button>`).join('')}</div>` : '') +
    (od.length ? `<div class="box" style="margin-bottom:12px"><b>${od.length} sin cerrar</b> <span class="mu">ya pasaron y siguen como planeadas: márcalas como realizadas, canceladas o no asistió.</span>${od.slice(0, 5).map(r => `<button class="li" data-mopen="Calendario|${r.uid}"><span>${esc(r.data.name)}</span><span class="mu">${fd(r.data.date)}</span></button>`).join('')}</div>` : '') +
    `<div class="bar" style="padding:0 0 12px"><div class="row"><button class="btn s g" data-cal="-1" aria-label="Anterior">←</button><button class="btn s g" data-cal="0">Hoy</button><button class="btn s g" data-cal="1" aria-label="Siguiente">→</button></div><b style="min-width:180px">${title[0].toUpperCase() + title.slice(1)}</b>${['mes', 'semana', 'agenda'].map(v => `<button class="vt ${q.v == v ? 'on' : ''}" data-cv="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}<select data-ct="tipo" aria-label="Tipo"><option value="">Tipo: todos</option>${opts([...CFG.meet, 'Tarea'], q.tipo)}</select><select data-ct="estado" aria-label="Estado"><option value="">Estado: todos</option>${opts(ESTADOS_EV, q.estado)}</select><input data-ct="c" list="dl_leads" placeholder="Contacto…" aria-label="Filtrar por contacto" value="${q.cx || ''}"></div>${body}${ICAL.cals.length ? `<div class="row" style="margin:18px 0 12px;gap:8px;flex-wrap:wrap">${ICAL.cals.map((c, i) => `<button class="vt ${hid.includes(c.uid) ? '' : 'on'}" data-ctog="${c.uid}" aria-pressed="${!hid.includes(c.uid)}" style="${hid.includes(c.uid) ? '' : 'background:' + (/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#3f4ed8') + ';border-color:transparent'}">${esc(c.name)}</button>`).join('')}</div>` : ''}<p class="mu">${gstat} ${secrets().length ? '<button class="btn s g" data-icalr>Actualizar</button>' : ''}</p>`;
}

// ---------- week with hours (Google Calendar style) ----------
const mins = t => { const [h, m] = (t || '').split(':'); return (+h || 0) * 60 + (+m || 0); }, HPX = 48, pad = n => String(n).padStart(2, '0');
function weekGrid(E, w0, ti) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(w0, i)), N = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'], t0 = today();
  const on = s => E.filter(r => r.data.date == s), timed = s => on(s).filter(r => r.data.start).sort((a, b) => mins(a.data.start) - mins(b.data.start)), allday = days.some(s => on(s).some(r => !r.data.start));
  const blk = (r, lane, n) => { const d = r.data, st = mins(d.start), en = Math.max(st + 25, d.end ? mins(d.end) : st + 60);
    return `<button class="ev ${ti(r)} ${['Cancelado', 'No asistió'].includes(d.estado) ? 'x' : d.estado == 'Realizado' ? 'ok' : ''}" data-mopen="Calendario|${r.uid}" title="${esc(d.name)} · ${esc(d.tipo)} · ${esc(d.estado)}" style="top:${st * HPX / 60}px;height:${(en - st) * HPX / 60 - 2}px;left:calc(${lane * 100 / n}% + 2px);width:calc(${100 / n}% - 4px)"><b>${esc(d.start)}</b> ${esc(d.name)}</button>`; };
  const col = s => { const L = timed(s), out = []; let cl = [], end = 0;
    const flush = () => { const n = Math.max(1, ...cl.map(x => x.lane + 1)); cl.forEach(x => out.push(blk(x.r, x.lane, n))); cl = []; };
    for (const r of L) { const st = mins(r.data.start), en = Math.max(st + 25, r.data.end ? mins(r.data.end) : st + 60); if (cl.length && st >= end) { flush(); end = 0; }
      let lane = 0; while (cl.some(x => x.lane == lane && x.en > st)) lane++; cl.push({ r, lane, en }); end = Math.max(end, en); }
    flush(); return out.join(''); };
  const now = new Date(), nowLine = s => s == t0 ? `<i class="nowl" style="top:${(now.getHours() * 60 + now.getMinutes()) * HPX / 60}px"></i>` : '';
  return `<div class="tg"><div class="tg-h"><div></div>${days.map((s, i) => `<div class="${s == t0 ? 'now' : ''}"><span>${N[i]}</span><button class="dn" data-mnew="${s}" aria-label="Nuevo evento el ${fd(s)}">${+s.slice(8)}</button></div>`).join('')}</div>
  ${allday ? `<div class="tg-h tg-ad"><div>todo el día</div>${days.map(s => `<div>${on(s).filter(r => !r.data.start).map(r => `<button class="ev ${ti(r)}" data-mopen="Calendario|${r.uid}">${esc(r.data.name)}</button>`).join('')}</div>`).join('')}</div>` : ''}
  <div class="tg-b" id="tgb"><div class="tg-g"><div class="tg-t">${Array.from({ length: 24 }, (_, h) => `<span style="top:${h * HPX}px">${h ? (h % 12 || 12) + (h < 12 ? ' AM' : ' PM') : ''}</span>`).join('')}</div>${days.map(s => `<div class="tg-c" data-day="${s}">${col(s)}${nowLine(s)}</div>`).join('')}</div></div></div>`;
}
document.addEventListener('click', e => { const c = e.target.classList?.contains('tg-c') && e.target; if (c) openRec('Calendario', null, { date: c.dataset.day, start: pad(Math.floor(e.offsetY / HPX)) + ':00', end: pad(Math.min(23, Math.floor(e.offsetY / HPX) + 1)) + ':00' }); });

// ---------- tasks and follow-ups: what is pending by date, not a table of contacts ----------
const TASK_VERB = { Nuevo: 'Escribir a', Contactado: 'Dar seguimiento a', Respondió: 'Responder y agendar con', Agendado: 'Reunión con', Entrevistado: 'Cerrar pendientes con' };
function tasksView() {
  const q = Q('Seguimientos'), t0 = today(), w = addDays(t0, 7), lists = ['', 'Candidatos', 'Interviews', 'Design partners', 'Inversionistas'];
  const L = S.leads.filter(l => l.next && (!q.l || inCrm(l, q.l))).sort((a, b) => a.next.localeCompare(b.next) || (b.prio || 0) - (a.prio || 0));
  const n = s => Math.round((new Date(s + 'T12:00') - new Date(t0 + 'T12:00')) / 864e5), rel = s => { const d = n(s); return d < 0 ? `hace ${-d} d` : d == 0 ? 'hoy' : d == 1 ? 'mañana' : `en ${d} d`; };
  const G = [['Vencidos', 'due', L.filter(l => l.next < t0)], ['Hoy', 'now', L.filter(l => l.next == t0)], ['Próximos 7 días', '', L.filter(l => l.next > t0 && l.next <= w)], ['Más adelante', '', L.filter(l => l.next > w)]];
  const row = l => `<div class="tk"><div class="tkd ${l.next < t0 ? 'due' : ''}"><b>${fd(l.next)}</b><span>${rel(l.next)}</span></div><button class="tkm" data-open="${l.id}"><b>${TASK_VERB[l.status || 'Nuevo'] || 'Contactar a'} ${esc(l.name || l.company || '#' + l.id)}</b><span class="mu">${esc([l.company, crmOf(l), l.status || 'Nuevo'].filter(Boolean).join(' · '))}</span>${l.notes ? `<span class="mu">${esc(l.notes.length > 120 ? l.notes.slice(0, 120) + '…' : l.notes)}</span>` : ''}</button><div class="row"><button class="btn s" data-tsnz="${l.id}" title="Posponer 3 días desde hoy">+3 días</button><button class="btn s g" data-tdone="${l.id}" title="Quitar la fecha de seguimiento">Hecho</button></div></div>`;
  const chips = lists.map(x => `<button class="vt ${q.l == x || (!q.l && !x) ? 'on' : ''}" data-tl="${x}">${x || 'Todas las listas'}</button>`).join('');
  const kp = `<div class="kpis" style="margin-top:0"><div class="kpi"><div class="sub">Vencidos</div><b class="${G[0][2].length ? 'due' : ''}">${G[0][2].length}</b></div><div class="kpi"><div class="sub">Hoy</div><b>${G[1][2].length}</b></div><div class="kpi"><div class="sub">Próximos 7 días</div><b>${G[2][2].length}</b></div><div class="kpi"><div class="sub">Más adelante</div><b>${G[3][2].length}</b></div></div>`;
  return head('Seguimientos', '') + `<div class="row" style="margin-bottom:12px;flex-wrap:wrap">${chips}</div>` + kp + (L.length ? G.filter(g => g[2].length).map(([t, c, X]) => `<section class="box tkg ${c}"><h2>${t} <b>${X.length}</b></h2>${(t == 'Más adelante' && !q.all ? X.slice(0, 25) : X).map(row).join('')}${t == 'Más adelante' && !q.all && X.length > 25 ? `<button class="btn g" data-tall>Ver los ${X.length}</button>` : ''}</section>`).join('') : '<div class="empty">Sin seguimientos pendientes. Cuando marques un contacto como «Contactado» el CRM le pone fecha de seguimiento.</div>');
}

// ---------- compare interviews (same rubric for everyone) ----------
// Candidates (co-founder candidates) are evaluated in "Candidate evaluation", not here.
const civ = () => IV.filter(i => { const l = get(i.lead); return !l || !inCrm(l, 'Candidatos'); });
function cmpIvView() {
  const rows = civ().map(i => { const d = i.data, T = ivTotals(d), prop = Array.from({ length: 10 }, (_, n) => { const p = 'q' + String(n + 1).padStart(2, '0'); return [d[p + '.sc'], d[p + '.ps']]; }), np = prop.filter(([c, p]) => (c === undefined || c === '') && p !== undefined && p !== '').length;
    return { i, d, T, prop, np, dp: d['pp.level'] || '' }; }).sort((a, b) => (b.T.pct ?? -1) - (a.T.pct ?? -1) || (b.d.date || '').localeCompare(a.d.date || ''));
  const v = (d, k) => esc(d[k] || '') || '<span class="mu">—</span>', nm = r => esc(r.d.lead_name || lname(r.i.lead) || 'Sin nombre');
  const cell = ([c, p]) => c !== undefined && c !== '' ? `<td class="s${c}"><b>${c}</b>` : p !== undefined && p !== '' ? `<td class="sp" title="Propuesto por el agente, sin confirmar"><i>${p}?</i>` : '<td class="mu">—';
  const score = r => r.T.n ? `<b>${r.T.pts} de ${r.T.max}</b> <span class="mu">(${r.T.pct}%) · ${r.T.n} de 10 preguntas puntuadas</span>` : r.np ? `<span class="mu">El agente propone ${r.np}; falta que las confirmes</span>` : '<span class="mu">Sin puntuar</span>';
  if (!rows.length) return head('Comparar entrevistas', '') + '<div class="empty">Todavía no hay entrevistas. Cuando cargues la primera aparecerá aquí.</div>';
  const main = `<table class="cmpiv"><thead><tr><th>Persona<th>Problema que contó<th>Tipo de cliente<th>Frecuencia<th>¿Pagaría?<th>Puntaje<th>Design partner</tr></thead><tbody>${rows.map(r => `<tr><td><button class="lnk" data-iv="${r.i.uid}"><b>${nm(r)}</b><span class="mu">${esc(r.d.company || '')}${r.d.company ? ' · ' : ''}${esc(r.d.date || 'sin fecha')}</span><span class="tag ${r.d.reviewed ? 'dir' : ''}">${r.d.reviewed ? 'Revisada' : 'Borrador'}</span></button><td style="text-align:left;max-width:280px">${v(r.d, 'pain1')}<td style="text-align:left">${v(r.d, 'an.client')}<td style="text-align:left">${v(r.d, 'frequency')}<td style="text-align:left">${v(r.d, 'wtp')}<td style="text-align:left">${score(r)}<td style="text-align:left">${({ explorando: 'Explorando', propuesto: 'Piloto propuesto', acordado: 'Piloto acordado' })[r.dp] || '<span class="mu">—</span>'}</tr>`).join('')}</tbody></table>`;
  const q10 = `<table class="cmpiv"><thead><tr><th>Persona${Array.from({ length: 10 }, (_, n) => `<th title="${esc(IQ[n])}">Q${n + 1}`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td><b>${nm(r)}</b>${r.prop.map(cell).join('')}</tr>`).join('')}</tbody></table><p class="mu">Q1 a Q10 son las 10 preguntas del guion. 0 a 3 es el puntaje confirmado; «2?» es lo que propone el agente y aún no suma. Pasa el cursor sobre Q para ver la pregunta.</p>`;
  const all = `<table class="cmpiv"><thead><tr><th>Variable${rows.map(r => `<th>${nm(r)}`).join('')}</tr></thead><tbody>${AN.map(([t, k, o]) => `<tr><td><b>${t}</b>${rows.map(r => `<td style="text-align:left">${o == 'dp' ? (r.d['pp.confirmed'] ? 'Confirmado' : 'No confirmado') : o == 'pilot' ? PL[r.d['pp.level'] || 'explorando'] : esc(r.d[k] || '') || '<span class="mu">—</span>'}`).join('')}</tr>`).join('')}</tbody></table>`;
  return head('Comparar entrevistas', '') + main + `<details class="box" style="margin-top:14px"><summary><b>Puntaje por pregunta</b> <span class="mu">Q1 a Q10</span></summary>${q10}</details><details class="box" style="margin-top:10px"><summary><b>Todas las variables lado a lado</b> <span class="mu">${AN.length} variables</span></summary>${all}</details>`;
}

// ---------- import a Google Forms survey (responses CSV) ----------
const csvParse = t => { const rows = []; let r = [], c = '', q = false; t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch == '"') { if (t[i + 1] == '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch == '"') q = true; else if (ch == ',') { r.push(c); c = ''; }
    else if (ch == '\n' || ch == '\r') { if (ch == '\r' && t[i + 1] == '\n') i++; r.push(c); c = ''; rows.push(r); r = []; } else c += ch; }
  if (c || r.length) { r.push(c); rows.push(r); } return rows.filter(x => x.some(v => v.trim())); };
// The type is guessed from the data (it can be corrected before importing); nothing is invented: the options are the real answers.
function guessType(vals) { const V = vals.map(v => v.trim()).filter(Boolean); if (!V.length) return { type: 'corto' }; const U = [...new Set(V)];
  if (V.every(v => /^[1-5]$/.test(v))) return { type: 'escala' };
  if (U.every(v => /^(s[ií]|no|yes)$/i.test(v))) return { type: 'sino' };
  const tok = [...new Set(V.flatMap(v => v.split(/,\s+/)))];
  if (V.length >= 3 && V.some(v => v.includes(', ')) && tok.length <= 10 && tok.every(x => x.length <= 60) && tok.some(tk => V.filter(v => v.split(/,\s+/).includes(tk)).length >= 2)) return { type: 'multiple', opts: tok };
  if (V.length >= 3 && U.length <= 8 && U.every(u => u.length <= 60)) return { type: 'unica', opts: U };
  return { type: V.some(v => v.length > 120 || v.includes('\n')) ? 'parrafo' : 'corto' }; }
let IMP = null;
function impPanel() {
  IMP = null; mw = null; $('md').classList.add('on');
  $('md').innerHTML = `<div class="row" style="justify-content:space-between"><h2 class="dh">Importar de Google Forms</h2><button type="button" class="btn s g" data-mclose>Cerrar</button></div>
  <ol class="mu"><li>En tu Google Form abre la pestaña <b>Respuestas</b>.</li><li>Pulsa los tres puntos (⋮) → <b>Descargar respuestas (.csv)</b>.</li><li>Elige aquí ese archivo.</li></ol><div class="f"><label for="imp_f">Archivo CSV de respuestas</label><input id="imp_f" type="file" accept=".csv,text/csv"></div><div id="imp_b"></div>`;
}
function impPreview(name, text) {
  const R = csvParse(text); if (R.length < 2) { $('imp_b').innerHTML = '<p class="due" role="alert">El archivo no tiene respuestas.</p>'; return; }
  const H = R[0], D = R.slice(1), tsCol = H.findIndex(h => /^(timestamp|marca (temporal|de tiempo))/i.test(h.trim())), emCol = H.findIndex(h => /(e-?mail|correo)/i.test(h));
  const qs = H.map((h, c) => c == tsCol ? null : { c, t: h.trim() || 'Pregunta ' + (c + 1), ...guessType(D.map(r => r[c] || '')) }).filter(Boolean);
  IMP = { name: name.replace(/\.csv$/i, ''), D, qs, tsCol, emCol, consent: false };
  const linked = emCol < 0 ? 0 : D.filter(r => impContact(r[emCol])).length;
  $('imp_b').innerHTML = `<div class="f"><label for="imp_n">Nombre de la encuesta</label><input id="imp_n" value="${esc(IMP.name)}" maxlength="120"></div>
  <p><b>${D.length}</b> respuestas · <b>${qs.length}</b> preguntas${emCol >= 0 ? ` · ${linked} se vinculan a un contacto del CRM por su correo exacto` : ''}. Revisa el tipo de cada pregunta:</p>
  <table class="mini"><tbody>${qs.map((q, i) => `<tr><td>${esc(q.t)}<td><select data-impq="${i}" aria-label="Tipo de ${esc(q.t)}">${Object.entries(QT).map(([k, l]) => `<option value="${k}" ${q.type == k ? 'selected' : ''}>${l}</option>`).join('')}</select></tr>`).join('')}</tbody></table>
  <label style="display:block;margin:14px 0"><input type="checkbox" id="imp_ok"> Confirmo que quienes respondieron aceptaron que se guarden sus respuestas (sin esto no se importa).</label>
  <button class="btn" data-impgo>Importar ${D.length} respuestas</button> <span id="imp_m" class="mu" role="status"></span>`;
}
const impContact = v => { const e = String(v || '').trim().toLowerCase(); if (!e.includes('@')) return ''; const L = S.leads.filter(l => (l.email || '').toLowerCase().split(/[,;\s]+/).includes(e)); return L.length == 1 ? L[0].id : ''; };
async function impGo(btn) {
  const msg = $('imp_m'), name = $('imp_n').value.trim(); if (!name) { msg.textContent = 'Ponle un nombre.'; msg.className = 'due'; return; } if (!$('imp_ok').checked) { msg.textContent = 'Sin la confirmación de consentimiento no se importa.'; msg.className = 'due'; return; }
  btn.disabled = true; msg.className = 'mu'; msg.textContent = 'Creando encuesta…'; const { D, qs, tsCol, emCol } = IMP, sid = 'surv-' + uuid().slice(0, 12);
  const Q_ = qs.map(q => { const o = q.type == 'sino' ? undefined : q.type == 'unica' || q.type == 'multiple' ? (q.opts?.length ? q.opts : [...new Set(D.flatMap(r => q.type == 'multiple' ? (r[q.c] || '').split(/,\s+/) : [r[q.c] || '']).map(x => x.trim()).filter(Boolean))].slice(0, 30)) : undefined; return { id: Math.random().toString(36).slice(2, 7), t: q.t, type: q.type, req: false, ...(o ? { opts: o } : {}) }; });
  if (Q_.some(q => ['unica', 'multiple'].includes(q.type) && (q.opts || []).length < 2)) { btn.disabled = false; msg.textContent = 'Una pregunta de opciones necesita al menos 2 respuestas distintas: cámbiale el tipo.'; msg.className = 'due'; return; }
  if (!(await recPut(sid, 'survey', { name, desc: 'Importada de Google Forms (CSV)', estado: 'Cerrada', audience: '', goal: 'Registro de una encuesta hecha en Google Forms', consent: 'Importada desde Google Forms. Confirmé que quienes respondieron aceptaron que se guarden sus respuestas.', questions: Q_ }))) { btn.disabled = false; return; }
  let ok = 0, fail = 0, skip = 0;
  const one = async (r, n) => { const ans = {}; qs.forEach((q, i) => { let v = (r[q.c] || '').trim(); if (!v) return; const t = Q_[i].type;
      if (t == 'sino') v = /^(s[ií]|yes)$/i.test(v) ? 'Sí' : /^no$/i.test(v) ? 'No' : ''; else if (t == 'escala') v = /^[1-5]$/.test(v) ? v : ''; else if (t == 'multiple') v = v.split(/,\s+/).map(x => x.trim()).filter(x => Q_[i].opts.includes(x)); else if (t == 'unica') v = Q_[i].opts.includes(v) ? v : '';
      else v = v.slice(0, 3000);
      if (v && v.length) ans[Q_[i].id] = v; });
    if (!Object.keys(ans).length) { skip++; return; }
    const c = emCol >= 0 ? impContact(r[emCol]) : '', good = await recPut('resp-' + uuid().slice(0, 12), 'resp', { survey: sid, at: '', at_raw: tsCol >= 0 ? (r[tsCol] || '').slice(0, 60) : '', answers: ans, consent: true, source: 'importada', import_row: String(n + 2), ...(c ? { contact: c } : {}) }); good ? ok++ : fail++; };
  for (let i = 0; i < D.length; i += 6) { await Promise.all(D.slice(i, i + 6).map((r, k) => one(r, i + k))); msg.textContent = `Importando… ${Math.min(i + 6, D.length)} de ${D.length}`; }
  IMP = null; Q('Encuestas').open = sid; $('md').classList.remove('on'); toast(`Importadas ${ok} respuestas${skip ? ` · ${skip} vacías omitidas` : ''}${fail ? ` · ${fail} fallaron` : ''}`); modDraw('Encuestas');
}

// ---------- encuestas ----------
const QT = { corto: 'Respuesta corta', parrafo: 'Párrafo', unica: 'Opción única', multiple: 'Selección múltiple', escala: 'Escala 1–5', sino: 'Sí / No' };
const respsOf = u => live('resp').filter(r => r.data.survey == u);
function surveyView() {
  const q = Q('Encuestas');
  if (q.open) { const s = byId(q.open); if (s) return surveyDetail(s); q.open = null; }
  const L = live('survey');
  return head('Encuestas', '<button class="btn g" data-simp>Importar de Google Forms</button><button class="btn" data-mnew>+ Nueva encuesta</button>') + (L.length ? `<table><thead><tr><th>Encuesta<th>Estado<th>Preguntas<th>Respuestas<th>Fechas</tr></thead><tbody>${L.map(r => `<tr tabindex="0" data-mopen="Encuestas|${r.uid}"><td><div class="nm">${esc(r.data.name)}</div><div class="mu">${esc(r.data.audience || '')}</div><td><span class="tag ${r.data.estado == 'Activa' ? 'dir' : ''}">${esc(r.data.estado)}</span><td>${(r.data.questions || []).length}<td>${respsOf(r.uid).length}<td class="mu">${fd(r.data.start)} ${r.data.end ? '→ ' + fd(r.data.end) : ''}</tr>`).join('')}</tbody></table>` : '<div class="empty">Todavía no hay encuestas.<br><br><button class="btn" data-mnew>Crear la primera encuesta</button> <button class="btn g" data-simp>Importar de Google Forms</button></div>');
}
function surveyDetail(s) {
  const d = s.data, Rs = respsOf(s.uid), qs = d.questions || [], url = `${location.origin}/s/${s.uid}`;
  const sum = qs.map(x => { const A = Rs.map(r => r.data.answers?.[x.id]).filter(v => v !== undefined && v !== ''), n = A.length;
    if (['unica', 'sino', 'multiple', 'escala'].includes(x.type)) { const O = x.type == 'sino' ? ['Sí', 'No'] : x.type == 'escala' ? ['1', '2', '3', '4', '5'] : x.opts || []; const cnt = o => A.filter(v => Array.isArray(v) ? v.includes(o) : v == o).length;
      return `<div class="box"><h2>${esc(x.t)}</h2><div class="mu">${n} de ${Rs.length} respuestas</div>${O.map(o => `<div class="br"><span>${esc(o)}</span><i><em style="width:${n ? cnt(o) * 100 / n : 0}%"></em></i><b>${cnt(o)}</b></div>`).join('')}${x.type == 'escala' && n ? `<div class="mu">Promedio: ${(A.reduce((t, v) => t + +v, 0) / n).toFixed(1)}</div>` : ''}</div>`; }
    return `<div class="box"><h2>${esc(x.t)}</h2><div class="mu">${n} de ${Rs.length} respuestas</div>${A.slice(0, 20).map(v => `<p style="margin:6px 0;white-space:pre-wrap">${esc(v)}</p>`).join('') || '<p class="mu">Sin respuestas.</p>'}</div>`; }).join('');
  const rows = Rs.map(r => `<div class="box" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><b>${r.data.at ? new Date(r.data.at).toLocaleString('es') : esc(r.data.at_raw || '')} <span class="tag">${esc(r.data.source || '')}</span></b><span class="row"><input list="dl_leads" data-rlink="${r.uid}" placeholder="Vincular a contacto…" value="${r.data.contact ? esc(lopt(get(r.data.contact) || { id: r.data.contact })) : ''}" aria-label="Contacto de esta respuesta"> <button class="btn s g" data-rdel="${r.uid}">Quitar</button></span></div>${qs.map(x => `<p style="margin:6px 0"><span class="mu">${esc(x.t)}</span><br>${esc([].concat(r.data.answers?.[x.id] ?? '—').join(', '))}</p>`).join('')}</div>`).join('');
  return `<div class="row" style="margin-bottom:12px"><button class="btn g" data-sback>← Encuestas</button><button class="btn g" data-medit="${s.uid}">Editar encuesta</button><button class="btn g" data-sman="${s.uid}">+ Registrar respuesta</button><button class="btn g" data-scsv="${s.uid}" ${Rs.length ? '' : 'disabled'}>Exportar CSV</button></div>
  <div class="box" style="margin-bottom:14px"><h2>${esc(d.name)} <span class="tag ${d.estado == 'Activa' ? 'dir' : ''}">${esc(d.estado)}</span></h2><p class="mu">${esc(d.goal || '')}</p>${d.estado == 'Activa' ? `<div class="row"><input readonly value="${esc(url)}" aria-label="Enlace público" style="flex:1;min-width:260px"><button class="btn s" data-copy="${esc(url)}">Copiar enlace</button></div>` : '<p class="mu">El enlace público aparece cuando la encuesta está Activa.</p>'}<p class="mu">${Rs.length} respuestas (${Rs.filter(r => r.data.source == 'pública').length} públicas, ${Rs.filter(r => r.data.source == 'manual').length} manuales, ${Rs.filter(r => r.data.source == 'importada').length} importadas).</p></div>
  <h2 style="font:600 17px 'Inter Tight'">Resumen por pregunta</h2><div class="grid">${sum || '<p class="mu">Sin preguntas.</p>'}</div><h2 style="font:600 17px 'Inter Tight';margin-top:18px">Respuestas individuales</h2>${rows || '<div class="empty">Aún no hay respuestas.</div>'}`;
}

// ---------- settings ----------
function cfgView() {
  const own = ME == 'owner', c = CFG, f = (k, l, h = '') => `<div class="f"><label for="c_${k}">${l}</label>${h}</div>`, inp = (k, t = 'text', x = '') => `<input id="c_${k}" data-cfg="${k}" type="${t}" value="${esc(c[k])}" ${x}>`, ta = k => `<textarea id="c_${k}" data-cfg="${k}" rows="6">${esc((c[k] || []).join('\n'))}</textarea>`;
  const origin = location.origin, local = /^(localhost|127\.0\.0\.1)/.test(location.hostname), mcpUrl = origin + '/mcp';
  const ai = `<section class="box w"><h2>Tres formas de conectarla</h2><p class="mu">Tú decides cuánto puede hacer: solo leer, o también editar (nunca borra).</p><div class="grid">
<div><b>1 · Copiloto dentro del CRM</b><p class="mu">El botón «Copiloto» (abajo a la derecha). Pegas tu llave de Anthropic u OpenAI y le hablas aquí mismo.</p></div>
<div><b>2 · ChatGPT o Claude (MCP)</b>${local ? `<p class="mu" style="color:var(--red)">Estás en <b>localhost</b>: ChatGPT y Claude necesitan una dirección pública con HTTPS. Despliega el CRM o abre un túnel HTTPS (por ejemplo con Cloudflare Tunnel) y vuelve a entrar por esa dirección.</p>` : ''}<div class="row"><input readonly value="${esc(mcpUrl)}" aria-label="Dirección del MCP" style="flex:1;min-width:200px"><button class="btn s" data-copy="${esc(mcpUrl)}">Copiar</button></div>
<ol class="mu" style="padding-left:20px;line-height:1.7;margin:8px 0 0"><li><b>Claude</b>: Configuración → Conectores → Agregar conector personalizado → pega la dirección.</li><li><b>ChatGPT</b>: Configuración → Apps → Crear app (modo desarrollador) → pega la dirección y elige OAuth.</li><li>Se abre una pantalla de este CRM: entra con tu cuenta y marca «Permitir también editar» solo si quieres que edite.</li></ol></div>
<div><b>3 · Scripts y agentes (API)</b><p class="mu">Llave de API en el encabezado <code>Authorization: Bearer …</code>. Documentación: <code>docs/AGENT-API.md</code> del proyecto. En el modo multiusuario genérala o renuévala en <a href="/account">tu cuenta</a> (renovarla desconecta ChatGPT y Claude).</p></div></div></section>
`;
  const TYPES = [['texto', 'Texto corto'], ['párrafo', 'Texto largo'], ['número', 'Número'], ['fecha', 'Fecha'], ['enlace', 'Enlace'], ['lista', 'Lista de opciones']];
  const fRow = f => `<div class="frow"><input data-fn maxlength="40" value="${esc(f?.l || '')}" placeholder="Nombre del campo" aria-label="Nombre del campo"><select data-ft aria-label="Tipo de campo">${TYPES.map(([v, l]) => `<option value="${v}" ${FTL[f?.t] == v ? 'selected' : ''}>${l}</option>`).join('')}</select><input data-fo value="${esc((f?.o || []).join(', '))}" placeholder="Opciones, separadas por coma" aria-label="Opciones" ${f?.t == 'sel' ? '' : 'hidden'}><button type="button" class="btn s g" data-fdel aria-label="Quitar campo">×</button></div>`;
  window.fRowHtml = fRow;
  const colEd = k => `<div class="box colbox" data-colid="${esc(k.id)}"><div class="fg"><div class="f"><label>Nombre de la sección</label><input data-cn maxlength="30" value="${esc(k.name)}" placeholder="Ej. Partners"></div><div class="f"><label>¿Cómo llamas a cada elemento? (singular)</label><input data-cs maxlength="30" value="${esc(k.noun || '')}" placeholder="Ej. partner"></div></div>
<div class="f"><label>Etapas por las que pasa cada elemento</label><textarea data-cst rows="3" placeholder="Una por línea">${esc((k.states?.length ? k.states : ['Nuevo', 'En curso', 'Hecho']).join('\n'))}</textarea><small class="mu">Una por línea, en orden. La primera es la inicial.</small></div>
<div class="f"><label>Información que guardas de cada uno</label><div data-fl>${(k.fields || []).map(fRow).join('')}</div><button type="button" class="btn s g" data-fadd>+ Agregar campo</button></div>
<label class="chk"><input type="checkbox" data-cl ${k.contact === false ? '' : 'checked'}>Poder vincular cada elemento a un contacto</label><div class="row" style="justify-content:flex-end"><button type="button" class="btn s g" data-coldel="${esc(k.id)}">Quitar esta sección</button></div></div>`;
  const cols = `<section class="box w"><h2>Tus secciones</h2><div id="colsed">${(c.collections || []).map(colEd).join('')}</div><div class="row"><button type="button" class="btn s g" data-coladd>+ Nueva sección</button><button type="button" class="btn s" data-cfgall>Guardar secciones</button></div><p class="mu" id="cfgmsg2" role="status"></p></section>`;
  window.colEdHtml = colEd;
  const tab = window.cfgTab || 'general';
  return `<div class="cfg"><div class="cft" role="tablist">${[['general', 'General'],['interviews', 'Entrevistas'],['pipeline', 'Ventas y reuniones'],['sections', 'Secciones'],['ai', 'Conectar tu IA'],['calendars', 'Calendarios'],['account', 'Cuenta y datos']].map(([k, n]) => `<button type="button" role="tab" class="chip ${tab == k ? 'on' : ''}" data-cptab="${k}">${n}</button>`).join('')}</div>
  <div class="cp" data-cp="general" ${tab == 'general' ? '' : 'hidden'}><h2 class="cph">General</h2><p class="mu cpl">Nombre, idioma, zona horaria y tus metas.</p><section class="box"><h2>Tu espacio</h2>${own ? '' : '<p class="mu">Cuenta limitada: solo lectura.</p>'}<div class="twocol">${f('lang', 'Idioma / Language', `<select id="c_lang" data-i18n-skip onchange="setLang(this.value)">${[['es', 'Español'], ['en', 'English']].map(([v, n]) => `<option value="${v}" ${(window.LANG || 'es') == v ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}${f('name', 'Nombre visible', inp('name'))}${f('tz', 'Zona horaria', inp('tz', 'text', 'list="dl_tz"'))}${f('datefmt', 'Formato de fecha', `<select id="c_datefmt" data-cfg="datefmt">${[['iso', 'AAAA-MM-DD'], ['dmy', 'DD/MM/AAAA'], ['mdy', 'MM/DD/AAAA']].map(([v, l]) => `<option value="${v}" ${c.datefmt == v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}${f('qlang', 'Idioma de las preguntas sugeridas en el Modo Piloto', `<select id="c_qlang" data-cfg="qlang"><option value="es" ${c.qlang == 'es' ? 'selected' : ''}>Español</option><option value="en" ${c.qlang == 'en' ? 'selected' : ''}>Inglés</option></select>`)}${f('remind', 'Recordatorio por defecto en eventos nuevos', `<select id="c_remind" data-cfg="remind">${[['', 'Sin recordatorio'], ['15', '15 minutos antes'], ['30', '30 minutos antes'], ['60', '1 hora antes'], ['1440', '1 día antes']].map(([v, l]) => `<option value="${v}" ${c.remind == v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}</div><datalist id="dl_tz">${(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).map(z => `<option>${z}</option>`).join('')}</datalist></section>
  <section class="box"><h2>Tus metas</h2><div class="twocol">${f('goal_interviews', 'Entrevistas objetivo', inp('goal_interviews', 'number', 'min="1"'))}${f('goal_dp', 'Design partners objetivo', inp('goal_dp', 'number', 'min="1"'))}</div><p class="mu">Son tu objetivo, no un resultado: el progreso se calcula solo con lo que guardes en el CRM.</p></section>
  </div>
  <div class="cp" data-cp="interviews" ${tab == 'interviews' ? '' : 'hidden'}><h2 class="cph">Entrevistas</h2><p class="mu cpl">Las preguntas que haces en cada conversación.</p><section class="box"><h2>Tus preguntas</h2><p class="mu">Escribe una pregunta por línea. Las respuestas que ya guardaste se asocian por posición: agrega las nuevas al final, o cambia todo antes de empezar a entrevistar.</p>${f('qs', 'Preguntas base (se puntúan 0 a 3)', `<textarea id="c_qs" data-cfg="qs" rows="10">${esc(IQ.join('\n'))}</textarea>`)}${f('fu', 'Preguntas de seguimiento (opcionales)', `<textarea id="c_fu" data-cfg="fu" rows="6">${esc(IF.join('\n'))}</textarea>`)}</section>
  <details class="box adv"><summary><b>Avanzado · cómo se puntúa cada pregunta</b></summary><p class="mu">La misma para todas las personas. Cambiarla afecta cómo se lee cada puntaje, no los puntajes ya guardados: si la cambias a media investigación, deja de ser comparable. Cámbiala al empezar.</p>${IQ.map((q, n) => `<div class="f"><label>Q${n + 1}. ${esc(q)}</label><div class="fg">${[0, 1, 2, 3].map(i => `<input data-rub="${n}|${i}" aria-label="Puntaje ${i} de la pregunta ${n + 1}" maxlength="120" value="${esc(ivRub(n)[i])}" ${own ? '' : 'disabled'}>`).join('')}</div></div>`).join('')}</details>
  </div>
  <div class="cp" data-cp="pipeline" ${tab == 'pipeline' ? '' : 'hidden'}><h2 class="cph">Ventas y reuniones</h2><p class="mu cpl">Las etapas de tus oportunidades y los tipos de reunión.</p><section class="box"><h2>Etapas de ventas</h2>${f('stages', 'Etapas (una por línea, en orden)', ta('stages'))}<p class="mu">Ganado y Perdido deben existir. No puedes quitar una etapa que tenga oportunidades.</p></section>
  <section class="box"><h2>Reuniones y aplicaciones</h2>${f('meet', 'Tipos de reunión (uno por línea)', ta('meet'))}${f('accelList', 'Checklist base de una aplicación (uno por línea)', ta('accelList'))}</section></div>
  <div class="cp" data-cp="sections" ${tab == 'sections' ? '' : 'hidden'}><h2 class="cph">Secciones</h2><p class="mu cpl">Crea tus propias listas, con los datos que necesites.</p>${cols}</div>
  <div class="cp" data-cp="ai" ${tab == 'ai' ? '' : 'hidden'}><h2 class="cph">Conectar tu IA</h2><p class="mu cpl">Usa Claude, ChatGPT o tu propia llave con este CRM.</p>${ai}</div>
  <div class="cp" data-cp="calendars" ${tab == 'calendars' ? '' : 'hidden'}><h2 class="cph">Calendarios</h2><p class="mu cpl">Ve tus reuniones de Google, Outlook o iCloud junto a las del CRM.</p><section class="box" ><h2>Conectar un calendario</h2><p class="mu">Solo lectura: el CRM nunca escribe en tus calendarios. Pegas un enlace secreto que tu calendario te da; se guarda en el servidor y no se vuelve a mostrar.</p>${secrets().map(s => `<div class="li" style="cursor:default"><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${/^#[0-9a-f]{6}$/i.test(s.data.color) ? s.data.color : '#3f4ed8'}"></i> <b>${esc(s.data.name)}</b><br><span class="mu">Enlace guardado en el servidor</span></span>${own ? `<button class="btn s g" data-icaldel="${s.uid}">Quitar</button>` : ''}</div>`).join('') || '<p class="mu">Todavía no hay calendarios conectados.</p>'}${own ? `<div class="seg" role="tablist" style="margin:16px 0 4px">${[['g', 'Google'], ['o', 'Outlook'], ['a', 'iCloud']].map(([k, n]) => `<button type="button" class="chip ${(window.icProv || 'g') == k ? 'on' : ''}" data-icprov="${k}">${n}</button>`).join('')}</div>
<ol class="mu" style="margin:6px 0 12px;padding-left:20px;line-height:1.7">${{ g: ['Abre <a href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noopener">Configuración de Google Calendar</a> y elige tu calendario a la izquierda.', 'Baja a «Integrar el calendario».', 'Copia la «Dirección secreta en formato iCal» y pégala abajo.'], o: ['Abre Outlook en la web → Configuración → Calendario → <a href="https://outlook.office.com/calendar/options/calendar/SharedCalendars" target="_blank" rel="noopener">Calendarios compartidos</a>.', 'En «Publicar un calendario» elige el calendario y el permiso «Puede ver todos los detalles», y pulsa Publicar.', 'Copia el enlace <b>ICS</b> y pégalo abajo.'], a: ['En la app Calendario de Mac: clic derecho en el calendario → «Compartir calendario…» → marca «Calendario público».', 'Copia el enlace que aparece (empieza por webcal://).', 'Pégalo abajo.'] }[window.icProv || 'g'].map(x => `<li>${x}</li>`).join('')}</ol>
<div class="fg"><div class="f"><label for="ic_u">Enlace secreto</label><input id="ic_u" type="password" autocomplete="off" placeholder="Pega aquí el enlace .ics o webcal://"></div><div class="f"><label for="ic_n">Nombre (opcional)</label><input id="ic_n" maxlength="60" autocomplete="off" placeholder="Ej. Trabajo"></div><div class="f"><label for="ic_c">Color</label><input id="ic_c" type="color" value="#3f4ed8"></div></div><button class="btn" data-icaladd>Conectar calendario</button> <span id="icmsg" class="mu" role="status"></span>` : ''}</section>
  </div>
  <div class="cp" data-cp="account" ${tab == 'account' ? '' : 'hidden'}><h2 class="cph">Cuenta y datos</h2><p class="mu cpl">Tu acceso, exportar y cerrar sesión.</p><section class="box"><h2>Tu acceso</h2><div class="srow"><span class="ico"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg></span><span class="sx"><b>${own ? 'Cuenta principal' : 'Cuenta limitada (agente)'}</b><span class="mu">${own ? 'Acceso completo a este CRM.' : 'Solo ver y actualizar. No puede exportar ni borrar.'}</span></span><span class="pill on">Sesión activa</span></div>
  <div class="acts">${own ? '<button class="btn g" data-export>Exportar todos los datos (JSON)</button>' : ''}<form method="post" action="/logout"><button class="btn g">Cerrar sesión</button></form></div>${own ? '<p class="mu note">La exportación incluye contactos, entrevistas y todos los módulos. No incluye contraseñas ni llaves.</p>' : ''}</section>
  <section class="box"><h2>Integraciones</h2><div class="srow"><span class="ico"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg></span><span class="sx"><b>Calendarios</b><span class="mu">${secrets().length ? `${secrets().length} conectado(s), en solo lectura. El CRM no escribe en tu calendario.` : 'Ninguno conectado todavía.'}</span></span><span class="pill ${secrets().length ? 'on' : ''}">${secrets().length ? 'Conectado' : 'No conectado'}</span></div>
  <div class="srow"><span class="ico"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg></span><span class="sx"><b>Tu IA (Claude, ChatGPT, copiloto)</b><span class="mu">Conecta la IA que ya usas para consultar y actualizar tu CRM.</span></span><button type="button" class="btn s g" data-cptab="ai">Configurar</button></div></section></div>
  ${own ? `<div class="cfgbar" data-cfgbar ${['general', 'interviews', 'pipeline'].includes(tab) ? '' : 'hidden'}><span id="cfgmsg" class="mu" role="status"></span><button class="btn" data-cfgall>Guardar cambios</button></div>` : '<span id="cfgmsg"></span>'}</div>`;
}

// ---------- edit panel ----------
const gmeta = t => MOD[t];
function openRec(t, uid, pre) {
  const m = gmeta(t), r = uid && recOf(t, uid); mt = t; mu = uid || uuid(); mErr = '';
  const base = m.deal ? { etapa: CFG.stages[0], moneda: 'USD' } : m.cal ? { estado: 'Planeado', tipo: CFG.meet[0], tz: CFG.tz, remind: CFG.remind } : m.survey ? { estado: 'Borrador', questions: [] } : { estado: m.st[0] };
  if (m.accel) base.checklist = CFG.accelList.map(t_ => ({ t: t_, done: false }));
  mw = r ? JSON.parse(JSON.stringify(r.data)) : { ...base, ...(m.evt ? { tz: CFG.tz } : {}), ...(pre || {}) }; mw.__new = !r;
  panel();
}
function fieldsFor(t) {
  const m = gmeta(t);
  if (m.deal) return [T('name', 'Nombre de la oportunidad', { req: 1 }), T('company', 'Empresa'), C, SEL('origin', 'Origen', ORIGEN), SEL('etapa', 'Etapa', CFG.stages), SEL('moneda', 'Moneda', ['USD', 'COP', 'EUR', 'MXN']), N('valor', 'Valor estimado', { min: 0 }), N('prob', 'Probabilidad % (la defines tú)', { min: 0, max: 100 }), D('cierre_est', 'Cierre estimado'), T('owner', 'Responsable'), T('product', 'Producto o servicio'), A('problem', 'Problema que se busca resolver'), T('next', 'Próximo paso'), D('nextdate', 'Fecha del próximo paso'),
    ...(mw.etapa == 'Ganado' ? [D('cierre_fecha', 'Fecha de cierre', { req: 1 }), N('valor_final', 'Valor final', { req: 1, min: 0 })] : []), ...(mw.etapa == 'Perdido' ? [A('motivo', 'Motivo de la pérdida', { req: 1 })] : []), A('notes', 'Notas')];
  if (m.cal) { const ivs = mw.contact ? (typeof IV != 'undefined' ? IV.filter(i => i.lead == mw.contact) : []) : [];
    return [T('name', 'Título', { req: 1 }), SEL('tipo', 'Tipo', [...CFG.meet, 'Tarea']), SEL('estado', 'Estado', ESTADOS_EV), D('date', 'Fecha', { req: 1 }), { k: 'start', l: 'Hora inicial', t: 'time' }, { k: 'end', l: 'Hora final', t: 'time' }, T('tz', 'Zona horaria'), T('place', 'Ubicación o enlace'), C, { k: 'contacts', l: 'Participantes', t: 'contacts' }, A('goal', 'Objetivo'),
      ...(ivs.length ? [{ k: 'interview', l: 'Entrevista vinculada (se actualiza al marcar Realizado)', t: 'sel', o: ['', ...ivs.map(i => i.uid)], lab: u => u ? `Entrevista · ${i_(u).data.date || 'sin fecha'}${i_(u).data.reviewed ? ' (revisada: no se modifica)' : ''}` : 'Ninguna' }] : []),
      SEL('remind', 'Recordatorio', ['', '15', '30', '60', '1440'], { lab: v => ({ '': 'Sin recordatorio', 15: '15 minutos antes', 30: '30 minutos antes', 60: '1 hora antes', 1440: '1 día antes' })[v] }), A('result', mw.estado == 'Realizado' ? 'Resultado (¿qué pasó?)' : 'Resultado'), T('next', 'Próxima acción'), D('nextdate', 'Fecha de la próxima acción'), A('notes', 'Notas')]; }
  if (m.survey) return [T('name', 'Título', { req: 1 }), SEL('estado', 'Estado', ['Borrador', 'Activa', 'Cerrada', 'Archivada']), A('desc', 'Descripción para quien responde'), A('goal', 'Objetivo (interno)'), T('audience', 'Audiencia'), D('start', 'Desde'), D('end', 'Hasta'), A('consent', 'Para qué recopilamos las respuestas (se muestra y se acepta antes de enviar)'), { k: 'questions', l: 'Preguntas', t: 'questions' }];
  return m.fields;
}
const i_ = u => (typeof IV != 'undefined' ? IV.find(i => i.uid == u) : null) || { data: {} };
function fieldHtml(f, v) {
  const id = 'f_' + f.k, a = `id="${id}" data-f="${f.k}"${f.req ? ' required aria-required="true"' : ''}`, w = f.w ? 'style="grid-column:1/-1"' : '', lab = `<label for="${id}">${esc(f.l)}${f.req ? ' *' : ''}</label>`;
  if (f.t == 'area') return `<div class="f" ${w}>${lab}<textarea ${a} rows="3">${esc(v)}</textarea></div>`;
  if (f.t == 'sel') return `<div class="f" ${w}>${lab}<select ${a}>${f.o.map(o => `<option value="${esc(o)}" ${o == v || (!v && o == '') ? 'selected' : ''}>${esc(f.lab ? f.lab(o) : o)}</option>`).join('')}</select></div>`;
  if (f.t == 'contact') return `<div class="f" ${w}>${lab}<input ${a} list="dl_leads" placeholder="Busca un contacto del CRM…" value="${v ? esc(lopt(get(v) || { id: v })) : ''}"></div>`;
  if (f.t == 'contacts') return `<div class="f" style="grid-column:1/-1"><label for="${id}">${esc(f.l)}</label><div class="row">${(v || []).map(id_ => `<span class="tag">${esc(lname(id_) || '#' + id_)} <button type="button" class="lnk" data-cdel="${f.k}|${id_}" aria-label="Quitar">×</button></span>`).join('')}</div><input id="${id}" data-cadd="${f.k}" list="dl_leads" placeholder="Agregar contacto…"></div>`;
  if (f.t == 'questions') return qEditor();
  const t = f.t == 'num' ? 'number' : f.t, x = f.t == 'num' ? `${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''} step="any"` : '';
  return `<div class="f" ${w}>${lab}<input ${a} type="${t}" ${x} value="${esc(v ?? '')}"></div>`;
}
const qEditor = () => `<div class="f" style="grid-column:1/-1"><label>Preguntas</label>${(mw.questions || []).map((q, i) => `<div class="box" style="padding:12px;margin:6px 0"><div class="row"><select data-qa="${i}|type" aria-label="Tipo de pregunta">${Object.entries(QT).map(([k, l]) => `<option value="${k}" ${q.type == k ? 'selected' : ''}>${l}</option>`).join('')}</select><label class="mu"><input type="checkbox" data-qa="${i}|req" ${q.req ? 'checked' : ''}> Obligatoria</label><span style="flex:1"></span><button type="button" class="btn s g" data-qmv="${i}|-1" aria-label="Subir">↑</button><button type="button" class="btn s g" data-qmv="${i}|1" aria-label="Bajar">↓</button><button type="button" class="btn s g" data-qdel="${i}">Eliminar</button></div><input data-qa="${i}|t" value="${esc(q.t)}" placeholder="Texto de la pregunta" aria-label="Texto de la pregunta" style="margin-top:6px">${['unica', 'multiple'].includes(q.type) ? `<textarea data-qa="${i}|opts" rows="3" placeholder="Una opción por línea" aria-label="Opciones" style="margin-top:6px">${esc((q.opts || []).join('\n'))}</textarea>` : ''}</div>`).join('')}<button type="button" class="btn s g" data-qadd>+ Agregar pregunta</button></div>`;
// ---------- preparation and interview inside the meeting card: it is the SAME information as the contact record and its interview ----------
const PQ = {}; let pqT;
const prepIv = id => ivOf(id).at(-1);
function prepHtml(l) {
  const d = prepIv(l.id)?.data || {}, ta = (k, rows, ph) => `<textarea data-pq="${k}" rows="${rows}" placeholder="${ph}" aria-label="${ph}">${esc(d[k] || '')}</textarea>`;
  const base = IQ.map((q, i) => `<div class="f"><label>${i + 1}. ${esc(q)}</label>${ta('q' + String(i + 1).padStart(2, '0') + '.a', 2, 'Respuesta')}</div>`).join('');
  const custom = Object.keys(d).filter(k => /^c\d+\.q$/.test(k)).map(k => `<div class="f"><label>${esc(d[k])}</label>${ta(k.slice(0, -2) + '.a', 2, 'Respuesta')}</div>`).join('');
  return `<div class="f" style="grid-column:1/-1;border-top:1px solid var(--line);padding-top:14px;margin-top:8px"><h3 style="margin:0 0 4px">Preparación y entrevista · ${esc(l.name || l.company || '#' + l.id)}</h3><p class="mu">Es la misma información de la ficha del contacto y de su entrevista: lo que cambies aquí se ve allí, y al revés.</p>
  <label>Quién es y cómo abordarla ${l.brief ? '<span class="tag">Sin verificar</span>' : ''}</label><textarea data-pl="brief" rows="8" placeholder="Brief de la reunión" aria-label="Brief de la reunión">${esc(l.brief || '')}</textarea>
  <label>Fuente del brief</label><input data-pl="brief_src" value="${esc(l.brief_src || '')}" aria-label="Fuente del brief">
  <label style="margin-top:12px">Preguntas y respuestas</label>${base}${custom}<div class="row" style="margin:6px 0"><input id="pq_new" placeholder="Pregunta nueva que hiciste" aria-label="Pregunta nueva" style="flex:1"><button type="button" class="btn s g" data-pqadd>Agregar pregunta</button></div>
  <label style="margin-top:12px">Transcripción</label>${ta('transcript', 12, 'Pega o carga aquí la transcripción')}
  ${d['ag.insights'] ? `<label style="margin-top:12px">Hallazgos del agente</label><p style="white-space:pre-wrap">${esc(d['ag.insights'])}</p>` : ''}
  <div class="row" style="margin-top:10px"><button type="button" class="btn g" data-pqopen="${l.id}">Abrir entrevista completa (puntajes y análisis)</button><span id="pqs" class="mu" role="status"></span></div></div>`;
}
function pqSet(k, v) {
  const id = mw.contact; let iv = prepIv(id);
  if (!iv) { iv = { uid: crypto.randomUUID(), lead: id, data: { date: mw.date || today() } }; IV.push(iv); PQ[iv.uid] = { lead: id, data: { date: iv.data.date } }; }
  iv.data[k] = v; (PQ[iv.uid] ||= { lead: id, data: {} }).data[k] = v;
  const s = $('pqs'); if (s) s.textContent = 'Guardando…'; clearTimeout(pqT); pqT = setTimeout(pqFlush, 700);
}
async function pqFlush() {
  for (const uid of Object.keys(PQ)) { const j = PQ[uid], r = await fetch('/api/interviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid, lead: j.lead, data: j.data }) }).catch(() => null), s = $('pqs');
    if (r?.ok) { delete PQ[uid]; if (s) s.textContent = 'Guardado'; } else { if (s) s.textContent = r?.status == 401 ? 'Sesión vencida: entra en otra pestaña; tu texto sigue aquí' : 'No se guardó · reintentando'; pqT = setTimeout(pqFlush, 4000); } }
}
document.addEventListener('input', e => {
  const t = e.target; if (!mw || !(t.dataset?.pq || t.dataset?.pl)) return;
  if (t.dataset.pq) return pqSet(t.dataset.pq, t.value);
  const l = get(mw.contact); if (l) { l[t.dataset.pl] = t.value; save(); const s = $('pqs'); if (s) s.textContent = 'Guardado'; }
});

function extras(t) {
  const m = gmeta(t); let h = '';
  if (t == 'Calendario' && !mw.__new && get(mw.contact)) h += prepHtml(get(mw.contact));
  if (m.datos) h += `<div class="f" style="grid-column:1/-1"><label>Datos con fuente</label><p class="mu">Marca como Confirmado solo lo que tenga fuente y fecha. Lo demás es hipótesis por verificar.</p>${(mw.datos || []).map((x, i) => `<div class="row" style="margin:4px 0"><input data-da="${i}|campo" value="${esc(x.campo)}" placeholder="Dato (p. ej. licencia)" aria-label="Dato" style="flex:1 1 130px"><input data-da="${i}|valor" value="${esc(x.valor)}" placeholder="Valor" aria-label="Valor" style="flex:1 1 130px"><select data-da="${i}|estado" aria-label="Estado del dato">${['Hipótesis', 'Confirmado'].map(o => `<option ${x.estado == o ? 'selected' : ''}>${o}</option>`).join('')}</select><input data-da="${i}|fuente" value="${esc(x.fuente)}" placeholder="Fuente (enlace o documento)" aria-label="Fuente" style="flex:1 1 150px"><input type="date" data-da="${i}|fecha" value="${esc(x.fecha)}" aria-label="Fecha de la fuente"><button type="button" class="btn s g" data-ddel="${i}">×</button></div>`).join('')}<button type="button" class="btn s g" data-dadd>+ Agregar dato</button></div>`;
  if (m.accel) h += `<div class="f" style="grid-column:1/-1"><label>Checklist de la aplicación</label>${(mw.checklist || []).map((x, i) => `<div class="row" style="margin:3px 0"><label style="flex:1"><input type="checkbox" data-ca="${i}|done" ${x.done ? 'checked' : ''}> <input data-ca="${i}|t" value="${esc(x.t)}" aria-label="Elemento" style="width:80%"></label><button type="button" class="btn s g" data-cdel2="${i}">×</button></div>`).join('')}<button type="button" class="btn s g" data-cadd2>+ Agregar elemento</button></div>
    <div class="f" style="grid-column:1/-1"><label>Preguntas y respuestas de esta aplicación</label>${(mw.answers || []).map((x, i) => `<div class="box" style="padding:10px;margin:5px 0"><input data-aa="${i}|q" value="${esc(x.q)}" placeholder="Pregunta" aria-label="Pregunta" style="margin-bottom:6px"><textarea data-aa="${i}|a" rows="3" placeholder="Respuesta de este programa" aria-label="Respuesta">${esc(x.a)}</textarea><button type="button" class="btn s g" data-adel="${i}">Quitar</button></div>`).join('')}<div class="row"><button type="button" class="btn s g" data-aadd>+ Pregunta</button>${live('answer').length ? `<select data-abank aria-label="Insertar del banco"><option value="">Insertar del banco…</option>${live('answer').map(b => `<option value="${b.uid}">${esc(b.data.q.slice(0, 60))}</option>`).join('')}</select>` : ''}</div></div>`;
  if (m.log) h += `<div class="f" style="grid-column:1/-1"><label>Historial</label>${[...(mw.log || [])].reverse().map(x => `<div class="li" style="cursor:default"><span><b>${esc(x.type)}</b> · <span class="mu">${new Date(x.at).toLocaleString('es')}</span><br>${esc(x.text)}</span></div>`).join('') || '<p class="mu">Sin actividad registrada.</p>'}<div class="row" style="margin-top:8px"><select id="lt" aria-label="Tipo de actividad">${m.log.map(o => `<option>${o}</option>`).join('')}</select><input id="lx" placeholder="Qué pasó o qué se dijo" aria-label="Detalle" style="flex:1"><button type="button" class="btn s" data-ladd>Agregar</button></div></div>`;
  if (m.evt && !mw.__new) h += `<div class="f" style="grid-column:1/-1"><label>Calendario y tareas</label><div class="row">${mw.calUid && byId(mw.calUid) ? `<button type="button" class="btn s g" data-mopen="Calendario|${mw.calUid}">Ver en el calendario</button>` : `<button type="button" class="btn s" data-evcal ${mw.start ? '' : 'disabled title="Pon primero la fecha de inicio"'}>Agregar al calendario</button>`}<input type="date" id="evtask" value="${esc(mw.reg_deadline || '')}" aria-label="Fecha de la tarea"><button type="button" class="btn s g" data-evtask>Crear tarea para esa fecha</button></div></div>`;
  return h;
}
// ---------- cards the agent created are compared with the calendar: they warn if the meeting moved or is gone (they are never changed by themselves) ----------
let SYNC = {};
function syncCheck() {
  SYNC = {}; if (!ICAL.cals.length || ICAL.cals.some(c => c.error)) return;
  const all = ICAL.cals.flatMap(c => c.events), k = (d, s, t) => d + '|' + (s || '') + '|' + nrm(t), used = new Set(), t0 = today(), lo = addDays(t0, -34), hi = addDays(t0, 119), near = (e, d) => Math.abs(new Date(e.date) - new Date(d));
  const cards = live('event').filter(r => r.data.source == 'agent' && !['Cancelado', 'Realizado', 'No asistió'].includes(r.data.estado)), gk = new Set(all.map(e => k(e.date, e.start, e.title))), rest = [];
  cards.forEach(r => { const x = k(r.data.date, r.data.start, r.data.name); gk.has(x) ? used.add(x) : rest.push(r); });
  rest.forEach(r => { const c = all.filter(e => nrm(e.title) == nrm(r.data.name) && !used.has(k(e.date, e.start, e.title))).sort((a, b) => near(a, r.data.date) - near(b, r.data.date))[0];
    if (c) { used.add(k(c.date, c.start, c.title)); SYNC[r.uid] = { k: 'moved', e: c }; } else if (r.data.date >= lo && r.data.date <= hi) SYNC[r.uid] = { k: 'gone' }; });
}
const syncBanner = () => { const s = SYNC[mu]; if (!s || !mw || mw.__new) return ''; const box = '<div class="box" style="border-color:#b3261e;margin:0 0 16px">';
  return s.k == 'moved' ? `${box}<b>Cambió en Google</b><p style="margin:4px 0 10px">Ahora: <b>${fd(s.e.date)} ${esc(s.e.start || '')}${s.e.end ? ' – ' + esc(s.e.end) : ''}</b>. Esta tarjeta sigue en ${fd(mw.date)} ${esc(mw.start || '')}.</p><button type="button" class="btn s" data-syncmv>Actualizar la tarjeta</button></div>`
    : `${box}<b>Ya no está en Google</b><p style="margin:4px 0 10px">No encuentro este evento en tus calendarios conectados: puede estar cancelado o con otro título.</p><button type="button" class="btn s g" data-synccx>Marcar como cancelada</button></div>`; };
const calTitle = t => t == 'Calendario' && !mw.__new ? (get(mw.contact) ? lname(mw.contact) : mw.name || 'Evento') : `${mw.__new ? 'Nuevo' : 'Editar'} ${gmeta(t).noun}`;
function panel() {
  fillLeads(); if (mt == 'Calendario') syncCheck(); const t = mt, m = gmeta(t), y = $('md'), sc = y.scrollTop, st = m.st && !m.deal && !m.cal && !m.survey ? [SEL('estado', 'Estado', m.st)] : [];
  const F = [...(m.deal || m.cal || m.survey ? [] : [T('name', m.fields[0].l, { req: 1 })]), ...st, ...(m.deal || m.cal || m.survey ? fieldsFor(t) : fieldsFor(t).slice(1))];
  y.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 class="dh">${calTitle(t)}</h2><button type="button" class="btn s g" data-mclose>Cerrar</button></div>${t == 'Calendario' && !mw.__new ? `<p class="mu" style="margin:6px 0 0;line-height:1.4">${esc(mw.name || '')} · ${fd(mw.date)}${mw.start ? ' ' + esc(mw.start) + (mw.end ? ' – ' + esc(mw.end) : '') : ''}</p>${joinBtn(httpsUrl(mw.place) || TW[mu] || '', 1)}${syncBanner()}` : ''}${mErr ? `<p class="due" role="alert">${esc(mErr)}</p>` : ''}
  <form id="mform" novalidate><div class="fg">${F.map(f => fieldHtml(f, mw[f.k])).join('')}</div>${extras(t)}<div class="row" style="margin:18px 0 6px"><button class="btn" type="submit">Guardar</button>${m.survey && !mw.__new ? `<button type="button" class="btn g" data-spre>Vista previa</button><button type="button" class="btn g" data-sopen="${mu}">Ver respuestas</button>` : ''}${!mw.__new ? `<button type="button" class="btn g" data-march>${mw.archived ? 'Desarchivar' : 'Archivar'}</button><button type="button" class="btn g del" data-mdel>Eliminar</button>` : ''}</div></form>`;
  y.classList.add('on'); y.scrollTop = sc;
}
function validate() {
  const t = mt, m = gmeta(t), d = mw, e = [];
  if (!(d.name || '').trim()) e.push('Falta el nombre o título.');
  if (m.deal) { if (!CFG.stages.includes(d.etapa)) e.push('Etapa inválida.'); if (d.prob !== undefined && d.prob !== '' && (d.prob < 0 || d.prob > 100)) e.push('La probabilidad va de 0 a 100.'); if (d.etapa == 'Ganado' && (!d.cierre_fecha || d.valor_final === undefined || d.valor_final === '')) e.push('Ganado pide fecha de cierre y valor final.'); if (d.etapa == 'Perdido' && !(d.motivo || '').trim()) e.push('Perdido pide el motivo.'); }
  if (m.cal) { if (!d.date) e.push('Falta la fecha.'); if (d.start && d.end && d.end < d.start) e.push('La hora final es anterior a la inicial.'); }
  if (m.datos) (d.datos || []).forEach((x, i) => { if (x.estado == 'Confirmado' && (!(x.fuente || '').trim() || !x.fecha)) e.push(`El dato "${x.campo || i + 1}" está Confirmado pero le falta fuente o fecha.`); });
  if (m.survey) { const qs = d.questions || []; if (d.estado == 'Activa') { if (!qs.length) e.push('Agrega al menos una pregunta antes de activarla.'); if (!(d.consent || '').trim()) e.push('Para activarla escribe para qué recopilas las respuestas.'); } qs.forEach((q, i) => { if (!(q.t || '').trim()) e.push(`La pregunta ${i + 1} no tiene texto.`); if (['unica', 'multiple'].includes(q.type) && (q.opts || []).length < 2) e.push(`La pregunta ${i + 1} necesita al menos 2 opciones.`); }); if (d.start && d.end && d.end < d.start) e.push('La fecha final es anterior a la inicial.'); }
  if (m.evt && d.start && d.end && d.end < d.start) e.push('La fecha de fin es anterior a la de inicio.');
  return e;
}
async function saveRec() {
  const e = validate(); if (e.length) { mErr = e.join(' '); return panel(); }
  const d = { ...mw }; const isNew = d.__new; delete d.__new;
  const prev = recOf(mt, mu)?.data;
  if (!(await recPut(mu, KIND[mt], d))) return;
  if (mt == 'Calendario' && d.estado == 'Realizado' && prev?.estado != 'Realizado') await syncInterview(d);
  toast('Guardado'); $('md').classList.remove('on'); mw = null; view();
}
// When a meeting is marked done, the result is noted on the linked interview (without creating another and without touching reviewed ones).
async function syncInterview(d) {
  const iv = d.interview && typeof IV != 'undefined' && IV.find(i => i.uid == d.interview); if (!iv) return;
  if (iv.data.reviewed) return toast('La entrevista vinculada ya está revisada: no se modificó');
  const note = `${d.date} · Reunión realizada (calendario): ${d.result || 'sin resultado registrado'}${d.next ? ' · Siguiente: ' + d.next : ''}`, notes = [iv.data.notes, note].filter(Boolean).join('\n');
  if (notes.length > 5000) return toast('Las notas de la entrevista están llenas: no se modificó');
  const r = await fetch('/api/interviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: iv.uid, lead: iv.lead, data: { notes, ...(iv.data.date ? {} : { date: d.date }) } }) }).catch(() => null);
  if (r?.ok) { iv.data.notes = notes; toast('Entrevista actualizada'); } else toast('No se pudo actualizar la entrevista');
}

// ---------- document events ----------
const parseVal = (e, f) => { const v = e.value; return f == 'contact' ? lparse(v) : e.type == 'number' ? (v === '' ? '' : +v) : v; };
document.addEventListener('input', e => {
  const t = e.target, md = t.closest('#md'); if (!md || !mw) return;
  if (t.dataset.f) mw[t.dataset.f] = parseVal(t, t.dataset.f);
  const sub = (a, k, i, key, val) => { (mw[a] ||= [])[i][key] = val; };
  for (const [att, arr] of [['qa', 'questions'], ['da', 'datos'], ['ca', 'checklist'], ['aa', 'answers']]) if (t.dataset[att]) { const [i, k] = t.dataset[att].split('|'); sub(arr, 0, +i, k, t.type == 'checkbox' ? t.checked : k == 'opts' ? t.value.split('\n').map(x => x.trim()).filter(Boolean) : t.value); }
});
document.addEventListener('change', async e => {
  if (e.target.matches?.('[data-ft]')) { const o = e.target.closest('.frow').querySelector('[data-fo]'); o.hidden = e.target.value != 'lista'; if (!o.hidden) o.focus(); }
  const t = e.target, md = t.closest('#md');
  if (md && mw) {
    if (t.dataset.f == 'etapa' || t.dataset.f == 'estado' || t.dataset.f == 'contact' || t.dataset.qa?.endsWith('|type')) { if (t.dataset.f) mw[t.dataset.f] = parseVal(t, t.dataset.f); if (t.dataset.qa) mw.questions[+t.dataset.qa.split('|')[0]].type = t.value; return panel(); }
    if (t.dataset.cadd) { const id = lparse(t.value); if (id) mw[t.dataset.cadd] = [...new Set([...(mw[t.dataset.cadd] || []), id])]; return panel(); }
    if (t.dataset.abank) { const b = byId(t.value); if (b) { (mw.answers ||= []).push({ q: b.data.q, a: b.data.a, bank: b.uid }); } return panel(); }
    return;
  }
  const q = mq[tab];
  if (t.dataset.mf !== undefined) { Q(tab).f[t.dataset.mf] = t.value; return modDraw(tab); }
  if (t.dataset.mq == 'all') { Q(tab).all = t.checked; return modDraw(tab); }
  if (t.dataset.msel !== undefined) { const Z = Q(tab); Z.sel = t.checked ? [...Z.sel, t.dataset.msel] : Z.sel.filter(x => x != t.dataset.msel); return; }
  if (t.dataset.mmove) { const r = byId(t.dataset.mmove), to = t.value; if (ETAPAS_CIERRE.includes(to)) { openRec(tab, r.uid, { etapa: to }); mw = { ...r.data, etapa: to, __new: false }; return panel(); } await recPut(r.uid, 'deal', { etapa: to }); return modDraw(tab); }
  if (t.dataset.ct !== undefined) { const Z = Q('Calendario'); if (t.dataset.ct == 'c') { Z.c = lparse(t.value) || ''; Z.cx = t.value; } else Z[t.dataset.ct] = t.value; return modDraw('Calendario'); }
  if (t.dataset.rlink) { await recPut(t.dataset.rlink, 'resp', { contact: lparse(t.value) || '' }); return modDraw(tab); }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset?.mq == 'q') { const Z = Q(tab); Z.q = t.value; const p = t.selectionStart; modDraw(tab); const n = document.querySelector('#mod [data-mq="q"]'); n.focus(); n.setSelectionRange(p, p); } });
document.addEventListener('change', async e => { const t = e.target; if (t.id == 'imp_f' && t.files[0]) { if (t.files[0].size > 5e6) { $('imp_b').innerHTML = '<p class="due">El archivo pesa más de 5 MB.</p>'; return; } impPreview(t.files[0].name, await t.files[0].text()); } if (t.dataset?.impq !== undefined && IMP) { const q = IMP.qs[+t.dataset.impq]; q.type = t.value; if (['unica', 'multiple'].includes(t.value) && !q.opts?.length) q.opts = []; } });
document.addEventListener('submit', e => { if (e.target.id == 'mform') { e.preventDefault(); saveRec(); } });
document.addEventListener('keydown', e => { if (e.key == 'Escape' && $('md')?.classList.contains('on')) { $('md').classList.remove('on'); mw = null; } if (e.key == 'Enter' && e.target.matches?.('#mod tr[data-mopen]')) e.target.click(); });
document.addEventListener('click', async e => {
  if (e.target.closest('input,select,textarea')) return;
  const b = e.target.closest('#mod button,#mod tr[data-mopen],#md button,[data-go],[data-mopen],[data-tpl],[data-cptab]'); if (!b) return; const a = b.dataset;
  if (a.tl !== undefined) { Q('Seguimientos').l = a.tl; return modDraw('Seguimientos'); }
  if ('tall' in a) { Q('Seguimientos').all = true; return modDraw('Seguimientos'); }
  if (a.tdone || a.tsnz) { const l = get(a.tdone || a.tsnz); if (!l) return; l.next = a.tdone ? '' : addDays(today(), 3); save(); toast(a.tdone ? 'Seguimiento hecho' : 'Pospuesto 3 días'); return view(); }
  if (a.go) { tab = a.go; fSt = ''; due = false; $('dr').classList.remove('on'); open = null; return view(); }
  if (a.mopen !== undefined) { const [t, u] = a.mopen.split('|'); if (u.startsWith('x:')) { e.stopPropagation(); return extPanel(u); } if (t != tab) { tab = t; view(); } e.stopPropagation(); if (t == 'Encuestas') { Q(t).open = u; return modDraw(t); } return openRec(t, u); }
  if (a.medit) return openRec('Encuestas', a.medit);
  if ('mnew' in a) { const pre = tab == 'Calendario' && a.mnew ? { date: a.mnew } : tab == 'Calendario' ? { date: today() } : undefined; return openRec(tab, null, pre); }
  if ('syncmv' in a || 'synccx' in a) { const s = SYNC[mu]; if (!s) return; const d = 'syncmv' in a ? { date: s.e.date, start: s.e.start || '', end: s.e.end || '' } : { estado: 'Cancelado' }; Object.assign(mw, d); b.disabled = true; if (await recPut(mu, 'event', d)) toast('Tarjeta actualizada'); await modLoad(); modDraw('Calendario'); return panel(); }
  if ('pqadd' in a) { const el = $('pq_new'), tx = el.value.trim(); if (!tx) return; const d = prepIv(mw.contact)?.data || {}, n = Math.max(0, ...Object.keys(d).map(k => (/^c(\d+)\.q$/.exec(k) || [])[1] | 0)) + 1; pqSet('c' + n + '.q', tx.slice(0, 500)); return panel(); }
  if (a.pqopen) { $('md').classList.remove('on'); mw = null; return ivOpen(get(a.pqopen)); }
  if ('mclose' in a) { $('md').classList.remove('on'); mw = null; return; }
  if (a.mv) { Q(tab).v = a.mv; return modDraw(tab); }
  if ('cofimp' in a) { // creates an evaluation record for each interviewed candidate that does not have one yet
    const has = new Set(live('cofounder').map(r => r.data.contact)), L = S.leads.filter(l => inCrm(l, 'Candidatos') && !has.has(l.id) && (l.status == 'Entrevistado' || ivOf(l.id).length || (l.summary || '').trim()));
    if (!L.length) return toast('No hay candidatos entrevistados nuevos para traer');
    b.disabled = true; let ok = 0; for (const l of L) if (await recPut('cof-' + uuid().slice(0, 12), 'cofounder', { name: l.name || l.company || 'Candidato ' + l.id, contact: l.id, estado: 'Primera conversación' })) ok++;
    toast(`Traídos ${ok} de ${L.length} candidatos entrevistados`); return modDraw('Cofundadores'); }
  if ('mcmp' in a) { const Z = Q(tab); Z.cmp = !Z.cmp; return modDraw(tab); }
  if (a.cal !== undefined) { const Z = Q('Calendario'); Z.d = a.cal == '0' ? today() : Z.v == 'mes' ? (() => { const x = new Date(Z.d.slice(0, 8) + '01T12:00'); x.setMonth(x.getMonth() + +a.cal); return x.toISOString().slice(0, 10); })() : addDays(Z.d, +a.cal * 7); return modDraw('Calendario'); }
  if (a.ctog) { const Z = Q('Calendario'), h = Z.hide || []; Z.hide = h.includes(a.ctog) ? h.filter(x => x != a.ctog) : [...h, a.ctog]; return modDraw('Calendario'); }
  if ('icalr' in a) return icalLoad(true);
  if (a.tpl) { const t = TEMPLATES[a.tpl], nm = ($('ob_n')?.value || '').trim(); if (!t) return; if (await recPut('main', 'config', { pilotRefs: {}, qs: null, fu: null, ...t.set, ...(nm ? { name: nm } : {}), onboarded: true })) { await modLoad(); view(); toast('Listo: tu CRM está armado. Puedes cambiarlo en Configuración.'); } return; }
  if (a.cptab) { window.cfgTab = a.cptab; document.querySelectorAll('.cp').forEach(p => p.hidden = p.dataset.cp != a.cptab); document.querySelectorAll('[data-cptab]').forEach(x => x.classList.toggle('on', x.dataset.cptab == a.cptab)); const bar = document.querySelector('[data-cfgbar]'); if (bar) bar.hidden = !['general', 'interviews', 'pipeline'].includes(a.cptab); return scrollTo({ top: 0 }); }
  if ('fadd' in a) { b.previousElementSibling.insertAdjacentHTML('beforeend', fRowHtml()); return b.previousElementSibling.lastElementChild.querySelector('[data-fn]').focus(); }
  if ('fdel' in a) return b.closest('.frow').remove();
  if ('coladd' in a) { $('colsed').insertAdjacentHTML('beforeend', colEdHtml({ id: 'x-' + Math.random().toString(36).slice(2, 8), name: '', noun: '', states: [], fields: [] })); return; }
  if (a.coldel) { const el = document.querySelector(`[data-colid="${a.coldel}"]`), n = live(a.coldel).length; if (n) return toast(`Tiene ${n} registros: no se puede quitar la sección mientras los tenga`); el?.remove(); return toast('Quitada. Guarda para confirmar.'); }
  if (a.icprov) { window.icProv = a.icprov; return modDraw('Configuración'); }
  if ('icaladd' in a) { const u = $('ic_u').value.trim(), msg = $('icmsg'); const n = $('ic_n').value.trim() || (/google/.test(u) ? 'Google Calendar' : /outlook/.test(u) ? 'Outlook' : /icloud/.test(u) ? 'iCloud' : 'Calendario'); if (!u) { msg.textContent = 'Pega el enlace secreto de tu calendario.'; msg.className = 'due'; return; }
    msg.textContent = 'Conectando…'; msg.className = 'mu'; b.disabled = true; const ok = await recPut('ical-' + uuid().slice(0, 12), 'secret', { name: n, url: u, color: $('ic_c').value }); b.disabled = false;
    if (ok) { await modLoad(); ICAL.at = 0; await icalLoad(true); const c = ICAL.cals.at(-1); modDraw('Configuración'); const m2 = $('icmsg'); if (m2) m2.textContent = c?.error ? 'Se guardó, pero Google respondió: ' + c.error : `Conectado: ${c.events.length} eventos en los próximos meses.`; } else { msg.textContent = 'No se guardó. Revisa que sea la dirección secreta en formato iCal (termina en basic.ics).'; msg.className = 'due'; } return; }
  if (a.icaldel) { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = '¿Quitar?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = 'Quitar'; } }, 3000); } if (await recDel(a.icaldel, 'secret')) { ICAL.at = 0; await icalLoad(true); toast('Calendario desconectado'); modDraw('Configuración'); } return; }
  if (a.cday) { const Z = Q('Calendario'); Z.v = 'semana'; Z.d = a.cday; return modDraw('Calendario'); }
  if (a.cv) { Q('Calendario').v = a.cv; return modDraw('Calendario'); }
  if ('simp' in a) return impPanel();
  if ('impgo' in a) return impGo(b);
  if (a.sopen) { Q('Encuestas').open = a.sopen; $('md').classList.remove('on'); mw = null; return modDraw('Encuestas'); }
  if ('sback' in a) { Q('Encuestas').open = null; return modDraw('Encuestas'); }
  if (a.copy) { await navigator.clipboard.writeText(a.copy).catch(() => {}); return toast('Enlace copiado'); }
  if (a.scsv) { const s = byId(a.scsv), qs = s.data.questions || [], R = respsOf(s.uid), cell = v => '"' + String([].concat(v ?? '').join('; ')).replace(/"/g, '""') + '"';
    const csv = [['fecha', 'fuente', 'contacto', ...qs.map(x => x.t)], ...R.map(r => [r.data.at || r.data.at_raw, r.data.source, r.data.contact ? lname(r.data.contact) : '', ...qs.map(x => r.data.answers?.[x.id])])].map(r => r.map(cell).join(',')).join('\n');
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); l.download = 'encuesta-' + s.uid + '.csv'; l.click(); return; }
  if (a.rdel) { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = '¿Seguro?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = 'Quitar'; } }, 3000); } await recDel(a.rdel, 'resp'); return modDraw('Encuestas'); }
  if (a.sman) return manualForm(a.sman);
  if ('export' in a) { const r = await fetch('/api/export'); if (!r.ok) return toast('No se pudo exportar'); const l = document.createElement('a'); l.href = URL.createObjectURL(await r.blob()); l.download = 'founder-crm-export.json'; l.click(); return; }
  if ('cfgall' in a) return cfgSave();
  if (a.cfgsave) { const v = document.querySelector('[data-cfg="cofQs"]').value.split('\n').map(x => x.trim()).filter(Boolean); if (!(await recPut('main', 'config', { cofQs: v }))) return; CFG.cofQs = v; return toast('Preguntas guardadas'); }
  if ('bsave' in a) { const q = $('bq').value.trim(), an = $('ba').value.trim(); if (!q || !an) return toast('Escribe la pregunta y la respuesta'); await recPut(mq.__bedit || uuid(), 'answer', { q, a: an }); mq.__bedit = null; return modDraw(tab); }
  if (a.bedit) { const r = byId(a.bedit); mq.__bedit = r.uid; $('bq').value = r.data.q; $('ba').value = r.data.a; return $('bq').focus(); }
  if (a.bdel) { await recDel(a.bdel, 'answer'); return modDraw(tab); }
  // panel
  if (!mw) return;
  if ('mdel' in a) { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = '¿Eliminar para siempre?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = 'Eliminar'; } }, 3500); } if (await recDel(mu, KIND[mt])) { $('md').classList.remove('on'); mw = null; toast('Eliminado'); view(); } return; }
  if ('march' in a) { if (await recPut(mu, KIND[mt], { archived: !mw.archived })) { $('md').classList.remove('on'); mw = null; toast('Hecho'); view(); } return; }
  if (a.cdel) { const [k, id] = a.cdel.split('|'); mw[k] = (mw[k] || []).filter(x => x != +id); return panel(); }
  if ('qadd' in a) { (mw.questions ||= []).push({ id: Math.random().toString(36).slice(2, 7), t: '', type: 'corto', req: false }); return panel(); }
  if (a.qdel !== undefined) { mw.questions.splice(+a.qdel, 1); return panel(); }
  if (a.qmv) { const [i, d] = a.qmv.split('|').map(Number), q = mw.questions, j = i + d; if (j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; return panel(); }
  if ('dadd' in a) { (mw.datos ||= []).push({ campo: '', valor: '', estado: 'Hipótesis', fuente: '', fecha: '' }); return panel(); }
  if (a.ddel !== undefined) { mw.datos.splice(+a.ddel, 1); return panel(); }
  if ('cadd2' in a) { (mw.checklist ||= []).push({ t: '', done: false }); return panel(); }
  if (a.cdel2 !== undefined) { mw.checklist.splice(+a.cdel2, 1); return panel(); }
  if ('aadd' in a) { (mw.answers ||= []).push({ q: '', a: '' }); return panel(); }
  if (a.adel !== undefined) { mw.answers.splice(+a.adel, 1); return panel(); }
  if ('ladd' in a) { const x = $('lx').value.trim(); if (!x) return; (mw.log ||= []).push({ at: new Date().toISOString(), type: $('lt').value, text: x }); if (!mw.__new) await recPut(mu, KIND[mt], { log: mw.log }); return panel(); }
  if ('spre' in a) return preview();
  if ('evcal' in a) { const id = uuid(); if (await recPut(id, 'event', { name: mw.name, tipo: 'Evento', estado: 'Planeado', date: mw.start, tz: mw.tz || CFG.tz, place: mw.place || mw.web || '', remind: CFG.remind, src: mu })) { mw.calUid = id; await recPut(mu, 'evt', { calUid: id }); toast('Agregado al calendario'); panel(); } return; }
  if ('evtask' in a) { const dt = $('evtask').value; if (!dt) return toast('Elige la fecha de la tarea'); const id = uuid(); if (await recPut(id, 'event', { name: 'Tarea: ' + mw.name, tipo: 'Tarea', estado: 'Planeado', date: dt, tz: CFG.tz, goal: mw.next || '', src: mu })) toast('Tarea creada en el calendario'); return; }
});
function preview() {
  const d = mw, qs = d.questions || [], inp = q => q.type == 'parrafo' ? '<textarea rows="3" disabled></textarea>' : ['unica', 'sino', 'multiple', 'escala'].includes(q.type) ? (q.type == 'sino' ? ['Sí', 'No'] : q.type == 'escala' ? [1, 2, 3, 4, 5] : q.opts || []).map(o => `<label style="display:block"><input type="${q.type == 'multiple' ? 'checkbox' : 'radio'}" disabled> ${esc(o)}</label>`).join('') : '<input disabled>';
  $('md').innerHTML = `<div class="row" style="justify-content:space-between"><h2 class="dh">Vista previa</h2><button type="button" class="btn s g" data-mpre-back>Volver a editar</button></div><p class="mu">Así la verá quien responda. Esta vista no envía nada.</p><h3>${esc(d.name)}</h3><p>${esc(d.desc || '')}</p>${qs.map(q => `<div class="f"><label>${esc(q.t)}${q.req ? ' *' : ''}</label>${inp(q)}</div>`).join('')}<div class="box"><label><input type="checkbox" disabled> ${esc(d.consent || '(falta el texto de consentimiento)')}</label></div>`;
  $('md').querySelector('[data-mpre-back]').onclick = panel;
}
function manualForm(u) {
  const s = byId(u), qs = s.data.questions || []; mt = 'Encuestas'; mu = null;
  $('md').innerHTML = `<div class="row" style="justify-content:space-between"><h2 class="dh">Registrar respuesta</h2><button type="button" class="btn s g" data-mclose>Cerrar</button></div><p class="mu">Para respuestas que te dieron fuera del enlace (por ejemplo en una llamada). Necesitas su consentimiento.</p><form id="rform">${qs.map(q => `<div class="f"><label for="r_${q.id}">${esc(q.t)}${q.req ? ' *' : ''}</label>${q.type == 'parrafo' ? `<textarea id="r_${q.id}" data-rq="${q.id}" rows="3"></textarea>` : ['unica', 'sino', 'escala'].includes(q.type) ? `<select id="r_${q.id}" data-rq="${q.id}"><option value=""></option>${(q.type == 'sino' ? ['Sí', 'No'] : q.type == 'escala' ? ['1', '2', '3', '4', '5'] : q.opts).map(o => `<option>${o}</option>`).join('')}</select>` : q.type == 'multiple' ? `<select id="r_${q.id}" data-rq="${q.id}" multiple size="${Math.min(5, (q.opts || []).length)}">${q.opts.map(o => `<option>${esc(o)}</option>`).join('')}</select>` : `<input id="r_${q.id}" data-rq="${q.id}">`}</div>`).join('')}<div class="f"><label for="r_c">Contacto (opcional)</label><input id="r_c" list="dl_leads"></div><label><input type="checkbox" id="r_ok"> Esta persona aceptó que guardemos sus respuestas: ${esc(s.data.consent || '')}</label><div class="row" style="margin-top:14px"><button class="btn" type="submit">Guardar respuesta</button></div></form>`;
  $('md').classList.add('on'); mw = null;
  $('rform').onsubmit = async ev => { ev.preventDefault(); if (!$('r_ok').checked) return toast('Sin consentimiento no se guarda la respuesta');
    const ans = {}; for (const q of qs) { const el = $('r_' + q.id), v = q.type == 'multiple' ? [...el.selectedOptions].map(o => o.value) : el.value.trim(); if (q.req && (!v || !v.length)) return toast('Falta responder: ' + q.t); if (v && v.length) ans[q.id] = v; }
    if (await recPut(uuid(), 'resp', { survey: u, at: new Date().toISOString(), answers: ans, consent: true, source: 'manual', contact: lparse($('r_c').value) || '' })) { $('md').classList.remove('on'); toast('Respuesta guardada'); modDraw('Encuestas'); } };
}
async function cfgSave() {
  const g = k => document.querySelector(`[data-cfg="${k}"]`), lines = k => g(k).value.split('\n').map(x => x.trim()).filter(Boolean), msg = document.querySelector('[data-cp]:not([hidden]) #cfgmsg2') || $('cfgmsg'), e = [];
  const stages = lines('stages'), used = new Set(live('deal').map(r => r.data.etapa)); const gi = +g('goal_interviews').value, gd = +g('goal_dp').value;
  if (new Set(stages).size != stages.length) e.push('Hay etapas repetidas.'); if (!stages.includes('Ganado') || !stages.includes('Perdido')) e.push('Ganado y Perdido deben existir.'); for (const u of used) if (!stages.includes(u)) e.push(`La etapa "${u}" tiene oportunidades: muévelas antes de quitarla.`);
  if (!(gi >= 1) || !(gd >= 1)) e.push('Las metas deben ser números positivos.'); if (!lines('meet').length) e.push('Deja al menos un tipo de reunión.');
  const qs = lines('qs'), fu = lines('fu'); if (!qs.length || qs.length > 30) e.push('Escribe entre 1 y 30 preguntas base.'); if (fu.length > 30) e.push('Máximo 30 preguntas de seguimiento.');
  const prev = Object.fromEntries((CFG.collections || []).map(k => [k.id, k])), collections = [], seenN = RESERVED(); for (const el of document.querySelectorAll('[data-colid]')) {
    const id = el.dataset.colid, name = el.querySelector('[data-cn]').value.trim(), noun = el.querySelector('[data-cs]').value.trim() || 'registro', L = s => el.querySelector(s).value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!name) { if (el.querySelectorAll('.frow [data-fn]').length && [...el.querySelectorAll('.frow [data-fn]')].some(i => i.value.trim()) || (prev[id] && live(id).length)) e.push('Una sección no tiene nombre.'); continue; }
    if (seenN.has(name.toLowerCase())) e.push(`El nombre «${name}» ya existe o está reservado.`); seenN.add(name.toLowerCase());
    const states = L('[data-cst]'); if (!states.length || states.length > 15 || new Set(states).size != states.length) e.push(`«${name}»: de 1 a 15 estados distintos.`);
    const old = Object.fromEntries((prev[id]?.fields || []).map(f => [f.l.toLowerCase(), f.k])), fields = [], labs = new Set();
    for (const row of el.querySelectorAll('.frow')) { const l = row.querySelector('[data-fn]').value.trim(), ty = row.querySelector('[data-ft]').value, o = row.querySelector('[data-fo]').value, t = FT[ty]; if (!l) continue;
      if (labs.has(l.toLowerCase())) e.push(`«${name}»: campo repetido «${l}».`); labs.add(l.toLowerCase());
      const opts = o.split(',').map(x => x.trim()).filter(Boolean); if (t == 'sel' && !opts.length) e.push(`«${name}»: el campo «${l}» es una lista: escribe sus opciones.`);
      fields.push({ k: old[l.toLowerCase()] || 'f' + Math.random().toString(36).slice(2, 7), l, t, ...(t == 'sel' ? { o: opts } : {}) }); }
    if (fields.length > 15) e.push(`«${name}»: máximo 15 campos.`);
    collections.push({ id, name, noun, states, fields, contact: el.querySelector('[data-cl]').checked }); }
  if (collections.length > 12) e.push('Máximo 12 secciones propias.');
  for (const k of CFG.collections || []) if (!collections.some(x => x.id == k.id) && live(k.id).length) e.push(`La sección «${k.name}» tiene registros: no se puede quitar.`);
  const rub = qs.map((_, n) => [0, 1, 2, 3].map(i => { const el = document.querySelector(`[data-rub="${n}|${i}"]`); return el ? el.value.trim() : RUB0[i]; })); if (rub.some(r => r.some(x => !x))) e.push('La rúbrica no puede tener niveles vacíos.');
  if (e.length) { msg.textContent = e.join(' '); msg.className = 'due'; return; }
  const v = { name: g('name').value.trim(), tz: g('tz').value.trim() || DEF.tz, datefmt: g('datefmt').value, qlang: g('qlang').value, remind: g('remind').value, goal_interviews: gi, goal_dp: gd, stages, meet: lines('meet'), accelList: lines('accelList'), rubric: rub, qs, fu, collections };
  msg.textContent = 'Guardando…'; msg.className = 'mu'; if (await recPut('main', 'config', v)) { CFG = { ...CFG, ...v }; IQ.length = 0; IQ.push(...qs); IF.length = 0; IF.push(...fu); window.Pilot?.setRefs(JSON.stringify(qs) != JSON.stringify(window.QS0) ? (CFG.pilotRefs || {}) : null); window.IRUBX = rub; METAS.entrevistas = gi; METAS.dp = gd; applyCollections(); view(); toast('Configuración guardada'); }
}

// ---------- integration with the rest of the CRM ----------
function modRel(l) { // what is linked to this contact, without duplicating its record
  const R = REC.filter(r => r.data.contact == l.id && !r.data.archived && KIND_T(r.kind)); if (!R.length) return '';
  return `<div class="f"><label>Relacionado en otros módulos</label><div class="row">${R.map(r => `<button class="btn s g" data-mopen="${KIND_T(r.kind)}|${r.uid}">${KIND_T(r.kind)}: ${esc(r.data.name || '')}</button>`).join('')}</div></div>`;
}
const KIND_T = k => Object.entries(KIND).find(([, v]) => v == k)?.[0];
function modDash() { // real metrics; each card leads to its list
  const t0 = today(), in7 = addDays(t0, 7), in14 = addDays(t0, 14);
  const ev = live('event').filter(r => ['Planeado', 'Confirmado'].includes(r.data.estado) && r.data.date >= t0 && r.data.date <= in7 && r.data.tipo != 'Tarea'), tk = live('event').filter(r => r.data.tipo == 'Tarea' && ['Planeado', 'Confirmado'].includes(r.data.estado) && r.data.date < t0);
  const open = live('deal').filter(r => !ETAPAS_CIERRE.includes(r.data.etapa)), cur = [...new Set(open.map(r => r.data.moneda || 'USD'))];
  const ap = live('accel').filter(r => r.data.deadline && r.data.deadline >= t0 && r.data.deadline <= in14 && !['Aplicada', 'Aceptada', 'Rechazada', 'Retirada'].includes(r.data.estado)), evs = live('evt').filter(r => r.data.start >= t0 && r.data.start <= addDays(t0, 30) && ['Interesante', 'Inscripción pendiente', 'Inscrito'].includes(r.data.estado));
  const cof = live('cofounder'), prov = live('provider').filter(r => ['Conversación activa', 'Due diligence', 'Integración en evaluación'].includes(r.data.estado)), net = live('net').filter(r => r.data.nextdate && r.data.nextdate < t0), rem = reminders(), od = overdue();
  const tile = (go, l, n, s) => `<button class="kpi" data-go="${go}" style="text-align:left;cursor:pointer"><div class="sub">${l}</div><b>${n}</b><div class="mu">${s}</div></button>`;
  return `<h2 style="font:600 17px 'Inter Tight';margin:18px 0 8px">Operación</h2><div class="kpis">
${tile('Calendario', 'Reuniones próximas', ev.length, 'planeadas o confirmadas en 7 días' + (rem.length ? ` · ${rem.length} recordatorio(s) activo(s)` : '') + (od.length ? ` · ${od.length} pasadas sin cerrar` : ''))}
${tile('Calendario', 'Tareas vencidas', tk.length, 'tareas del calendario con fecha pasada')}
${tile('Pipeline comercial', 'Oportunidades abiertas', open.length, cur.length ? cur.map(c => { const L = open.filter(r => (r.data.moneda || 'USD') == c); return `${money(L.reduce((s, r) => s + (+r.data.valor || 0), 0), c)} total · ${money(Math.round(L.reduce((s, r) => s + (+r.data.valor || 0) * (+r.data.prob || 0) / 100, 0)), c)} ponderado`; }).join('<br>') : 'sin valor registrado')}
${tile('Aceleradoras', 'Aplicaciones por cerrar', ap.length, 'con fecha límite en 14 días y sin enviar')}
${tile('Eventos', 'Eventos próximos', evs.length, 'interesantes o inscritos en 30 días')}
${tile('Candidatos', 'Cofundadores (candidatos)', S.leads.filter(l => inCrm(l, 'Candidatos')).length, `${S.leads.filter(l => inCrm(l, 'Candidatos') && l.status == 'Agendado').length} agendados · ${S.leads.filter(l => inCrm(l, 'Candidatos') && l.status == 'Respondió').length} respondieron`)}
${tile('Proveedores', 'Proveedores en evaluación', prov.length, 'conversación activa, due diligence o integración')}
${tile('Networking', 'Seguimientos vencidos', net.length, 'relaciones con próxima acción pasada')}</div><p class="mu">Cada cifra sale de los registros guardados; sin datos aparece 0. Una persona cuenta una sola vez por módulo.</p>`;
}
const fillLeads = () => { $('dl_leads').innerHTML = S.leads.map(l => `<option value="${esc(lopt(l))}"></option>`).join(''); };
addEventListener('focus', () => { if (!$('md')?.classList.contains('on')) modLoad(); });
Object.assign(window, { MODTABS, modLoad, modDraw, modDash, modRel, modCount });
})();
