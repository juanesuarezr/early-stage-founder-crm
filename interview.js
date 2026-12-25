// Entrevistas de descubrimiento (sin datos: todo llega de /api/interviews con sesión).
const IQ = ['Could you briefly tell me about your company and what you do day to day?', 'What are the biggest challenges you\'re currently facing in your work?', 'Which tasks still take a lot of manual effort or someone\'s constant attention, and why?', 'Has this problem come up recently in a way that cost you time, money or customers?', 'Can you walk me through a specific example where this became a problem?', 'How are you currently solving that problem?', 'What are the limitations of your current solution?', 'How frequently does this happen, and what does it cost you in time or money?', 'Are you actively looking for a solution or allocating resources to solve this?', 'Who else would you recommend I speak with to better understand this space?'];
const IF = ['Which alternatives have you evaluated, and why weren\'t they enough?', 'What would need to happen for you to trust a new solution with this part of your work?', 'What prevents you from fixing or automating this today?', 'If a perfect solution existed tomorrow, what problems would remain?', 'How much time or money have you already invested in solving this?', 'Who owns this problem within your organization?', 'Would you be open to testing a solution if we decided to build one?', 'What else is holding your team back from solving this?'];
// Rúbrica única 0-3 por pregunta base: la misma para todos. Editable en Configuración (window.IRUBX).
const IR = [['No explicó su empresa', 'Descripción vaga', 'Descripción clara, sin detalle', 'Descripción clara con clientes y contexto concretos'],
  ['Ningún reto', 'Retos genéricos', 'Reto concreto de su trabajo', 'Reto concreto con detalle y consecuencias'],
  ['No dijo', 'Habla de trabajo manual en general', 'Tareas manuales concretas', 'Tareas manuales concretas y por qué siguen así'],
  ['No', 'Lo ha pensado o probado', 'Ya ocurre en parte', 'Ocurre hoy y tiene un costo'],
  ['Sin ejemplo', 'Ejemplo hipotético', 'Ejemplo real sin detalle', 'Caso real: quién, cuándo y qué falló'],
  ['No hace nada', 'Manual u ocasional', 'Parche propio o proceso manual recurrente', 'Solución propia o de un proveedor, en uso y con costo'],
  ['No sabe', 'Quejas vagas', 'Límites concretos', 'Límites concretos que lo bloquean hoy'],
  ['No sabe', 'Solo cualitativo («a veces»)', 'Frecuencia o costo cuantificado', 'Frecuencia y costo cuantificados'],
  ['No', 'Curiosidad', 'Evalúa activamente', 'Tiene presupuesto, responsable o plazo'],
  ['Ninguno', 'Menciona a alguien sin nombre', 'Da un nombre', 'Da nombres y ofrece presentarlos']];
// Tabla de análisis: las mismas 12 variables para todas las entrevistas. Vacío = «No evaluado». Design partner y Piloto se derivan de lo que tú validas (no se escriben aquí).
const AN = [['Mercado', 'an.market'], ['Caso de uso', 'an.usecase'], ['Tipo de cliente', 'an.client', ['Individuo', 'Startup', 'Pyme', 'Empresa grande', 'Sector público', 'Otro']], ['Cómo lo resuelve hoy', 'an.channel', ['Hoja de cálculo', 'Herramienta de pago', 'Servicio externo', 'Desarrollo propio', 'No lo resuelve', 'Otro']],
  ['Solución actual', 'solutions'], ['Problema identificado', 'pain1'], ['Barrera mencionada', 'an.barrier', ['Regulación y cumplimiento', 'Seguridad y privacidad', 'Costo', 'Integración técnica', 'Confianza del cliente', 'Ninguna', 'Otra']],
  ['Frecuencia', 'frequency', 'F'], ['Impacto económico', 'impact'], ['Disposición de pago', 'wtp', 'W'], ['Design partner', '', 'dp'], ['Piloto', '', 'pilot']];
const ANK = new Set(AN.map(r => r[1]).filter(Boolean));
const PL = { explorando: 'No acordado', propuesto: 'Propuesto, sin acordar', acordado: 'Acordado' };
const ivAnalysis = (d = cur.data) => `<h2 style="font:600 22px 'Inter Tight',sans-serif;margin:18px 0 6px">Análisis de la entrevista</h2><table class="anl"><thead><tr><th>Variable<th>Hallazgo</tr></thead><tbody>${AN.map(([t, k, o]) => `<tr><td>${t}<td>${o == 'dp' ? (d['pp.confirmed'] ? 'Confirmado' : 'No confirmado') : o == 'pilot' ? PL[d['pp.level'] || 'explorando'] : Array.isArray(o) || o == 'F' || o == 'W' ? ivOpts(k, [['', 'No evaluado'], ['Desconocido', 'Desconocido'], ...(Array.isArray(o) ? o : SEL[o == 'F' ? 'frequency' : 'wtp']).map(v => [v, v])]) : `<input data-i="${k}" maxlength="5000" placeholder="No evaluado" value="${ivVal(k)}">`}`).join('')}</tbody></table>`;
const RUB0 = ['Sin respuesta', 'Vaga', 'Concreta', 'Concreta, con ejemplo y detalle'];
const ivRub = n => (window.IRUBX && window.IRUBX[n]) || IR[n] || RUB0;
const QN = p => /^q(\d\d)$/.test(p) ? +p.slice(1) - 1 : -1;
const ivTotals = d => { let pts = 0, n = 0; for (let i = 0; i < 10; i++) { const v = d['q' + String(i + 1).padStart(2, '0') + '.sc']; if (v !== undefined && v !== '') { pts += +v; n++; } } return { pts, n, max: n * 3, pct: n ? Math.round(pts * 100 / (n * 3)) : null }; };
const IS = [['', 'No preguntada'], ['answered', 'Respondida'], ['na', 'No aplica'], ['unknown', 'No lo sabe'], ['declined', 'No quiso responder']];
const NE = ['No evaluado', 'Desconocido'];
const SEL = {
  company_maturity: ['Idea', 'Prototipo', 'Con clientes', 'A escala'], mention: ['Espontánea', 'Inducida por la pregunta'],
  frequency: ['Diaria', 'Semanal', 'Mensual', 'Ocasional'], severity: ['Baja', 'Media', 'Alta', 'Crítica'], urgency: ['Baja', 'Media', 'Alta'],
  budget: ['Sí', 'No'], interest: ['Ninguno', 'Interés general', 'Compromiso concreto'], wtp: ['Sí, con cifra', 'Sí, sin cifra', 'No'], dp_interest: ['Sí', 'Quizá', 'No'],
};
// [campo, etiqueta, filas]
const IDOC = [['date', 'Fecha'], ['duration', 'Duración (minutos)'], ['profile', 'Perfil del entrevistado'], ['segment', 'Segmento de cliente'], ['company_maturity', 'Madurez de la empresa'], ['summary', 'Resumen de la entrevista', 5],
  ['pain1', 'Dolor principal'], ['mention', 'Cómo surgió el dolor principal'], ['pain2', 'Dolor secundario'], ['examples', 'Ejemplos concretos de primera mano', 3], ['solutions', 'Soluciones y atajos actuales (y sus límites)', 3], ['competitors', 'Competidores mencionados'],
  ['frequency', 'Frecuencia'], ['severity', 'Severidad'], ['impact', 'Impacto económico', 2], ['effort', 'Esfuerzo de ingeniería', 2], ['urgency', 'Urgencia'], ['budget', 'Presupuesto existente'], ['decision_maker', 'Quién decide la compra'], ['interest', 'Interés comercial'], ['wtp', 'Disposición a pagar'], ['dp_interest', 'Interés en ser design partner'], ['barriers', 'Barreras de adopción', 2],
  ['quotes', 'Citas textuales (solo lo que dijo)', 3], ['evidence_for', 'Evidencia que apoya', 3], ['evidence_against', 'Evidencia que contradice', 3], ['opportunities', 'Oportunidades nuevas', 2], ['referrals', 'Referidos', 2], ['followups', 'Próximas acciones', 2], ['recording', 'URL de la grabación'], ['transcript', 'Transcripción', 14]];

let IV = [], cur = null, ivPend = {}, ivT, ivQ = Promise.resolve(), ivTick;
const ivOf = id => IV.filter(i => i.lead == id);
const ivPending = l => ivOf(l.id).some(i => !i.data.reviewed) || (l.status == 'Entrevistado' && !ivOf(l.id).length);
// Para el tablero: si el lead no tiene resumen propio, usa el de su última entrevista.
const ivText = l => { const d = ivOf(l.id).at(-1)?.data; return d ? { ...l, summary: l.summary || d.summary || '', pains: l.pains || [d.pain1, d.pain2].filter(Boolean).join('; '), transcript: l.transcript || d.transcript || '' } : l; };
const ivLoad = () => fetch('/api/interviews').then(r => r.ok && r.json().then(d => { IV = d.rows; if (S.leads.length) view(); })).catch(() => {});
const ivSection = l => `<div class="f"><label>Entrevistas</label>${ivOf(l.id).map((i, n) => `<button type="button" class="li" data-iv="${i.uid}"><span>Entrevista ${n + 1} · ${esc(i.data.date || 'sin fecha')}</span><span class="tag ${i.data.reviewed ? 'dir' : ''}">${i.data.reviewed ? 'Revisada' : 'Borrador'}</span></button>`).join('')}<button type="button" class="btn s g" data-ivnew="${l.id}">+ Nueva entrevista</button>${inCrm(l, 'Design partners') ? `<button type="button" class="btn s" data-ivpilot="${l.id}">Preparar piloto</button>` : ''}</div>`;

// Guion para consultar antes o durante la llamada, sin abrir un lead.
const ivGuide = () => { const list = (t, L) => `<section class="box" style="max-width:760px;margin:14px auto;font-size:16px"><h2>${t}</h2><ol>${L.map(q => `<li style="margin:10px 0">${q}</li>`).join('')}</ol></section>`; return list('Preguntas base · 15 minutos (máximo 20)', IQ) + list('De seguimiento · solo si vienen al caso', IF); };

// ---- Modo Piloto: reglas locales de pilot.js; notas y transcripción van a los mismos campos que «En vivo» y «Documentación». ----
// Una sola entrada de transcripción con dos fuentes. La manual funciona; la local no está conectada (ver ivLocal.why).
const ivLocal = { available: false, why: 'La transcripción automática en vivo no está conectada: pega o escribe lo que dicen en el panel. Para conectar una fuente haría falta que publique segmentos (por ejemplo una carpeta o un puerto local documentado).' };
const ivList = (k, id) => [...new Set([...(cur.data[k] || '').split(','), id])].filter(Boolean).join(',');
function ivFeed(text, source, kind) {
  text = text.trim(); if (!text) return;
  const k = kind == 'transcript' ? 'transcript' : 'notes', all = [cur.data[k], text].filter(Boolean).join('\n');
  if (all.length > (k == 'transcript' ? 300000 : 5000)) return toast(k == 'notes' ? 'Las notas están llenas (5.000). Pega como transcripción' : 'Transcripción demasiado larga');
  ivSet(k, all); if (source == 'local') ivSet('pilot.src', ivList('pilot.src', 'local')); ivSave();
}
// Bloque de nivel: se repinta solo (sin tocar lo que escribes) cada vez que cambia un campo de Piloto.
function ivLevel() {
  const P = Pilot, d = cur.data, a = P.analyze(d), lvl = d['pp.level'] || 'explorando', sug = P.level(d, a), need = P.blockers(d), conf = a.S.confirm[0];
  const chk = (k, t, dis) => `<label style="display:block;margin:6px 0"><input type="checkbox" data-i="${k}" ${d[k] ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${t}</label>`;
  return `<p><span class="tag dir">${P.LEVELS[lvl]}</span> · sugerido por lo registrado: <b>${P.LEVELS[sug]}</b></p>${sug != lvl ? `<button class="btn s g" data-plevel="${sug}">Aplicar «${P.LEVELS[sug]}»</button>` : ''}<p class="mu">«Piloto acordado» pide confirmación explícita, flujo, responsable, fecha y tu validación. Un «me interesa», una cita o una invitación no cuentan. Nada se aplica solo, ni el estado del CRM.</p>${need.length ? `<p class="mu">Falta: ${need.join(', ')}.</p>` : ''}${chk('pp.confirmed', 'El prospecto confirmó explícitamente que quiere probarlo')}${conf ? `<div class="mu">«${esc(conf.text)}» · ${conf.kind} ${conf.ref}</div>` : ''}${chk('pp.validated', 'Lo valido yo', need.some(n => n != 'Mi validación'))}`;
}
function ivPilot(l) {
  const P = Pilot, d = cur.data, a = P.analyze(d), en = d['pilot.lang'] == '1', id = P.recommend(d, a), q = id && P.question(id, d, en, l), dr = P.draft(d, a), op = P.opening(l), miss = P.missing(l);
  const box = (t, h, st = '') => `<section class="box" style="${st}"><h2>${t}</h2>${h}</section>`, chk = (k, t) => `<label style="display:block;margin:6px 0"><input type="checkbox" data-i="${k}" ${d[k] ? 'checked' : ''}> ${t}</label>`;
  const cite = x => `<div class="mu">«${esc(x.quote)}»${x.cut ? '…' : ''} · ${x.kind} ${x.ref}</div>`;
  const pick = `<select data-ppick style="border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:#fff"><option value="">Elegir otra…</option>${Object.keys(P.BANK).filter(k => k != id && !a.asked.has(k)).map(k => `<option value="${k}">${esc(P.BANK[k].es)}</option>`).join('')}</select>`;
  // Cabina: la siguiente pregunta, grande y siempre a la vista.
  const ask = id == 'close' ? `<p style="font-size:18px;margin:0 0 10px">En lo dicho no hay evidencia de un dolor relevante.</p><button class="btn" data-pclose>Cerrar como «No se identificó un problema relevante»</button> ${pick}`
    : id ? `<textarea data-i="pq.${id}" rows="2" maxlength="500" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px 12px;font:600 21px/1.3 'Inter Tight',sans-serif;letter-spacing:-.01em;resize:vertical">${esc(q.text)}</textarea><div class="mu" style="margin:6px 0 10px">Por qué: ${esc(q.why)}</div><div class="row" style="align-items:center"><button class="btn" data-pask="${id}">Ya la hice</button><button class="btn g" data-pskip="${id}">Ignorar</button>${pick}${chk('pilot.lang', 'Sugerir en inglés')}</div>`
    : '<p style="font-size:18px;margin:0">Listo. Escribe o pega lo que te digan y aquí aparece la siguiente pregunta.</p>';
  const cockpit = `<section class="box" style="position:sticky;top:0;z-index:3;border-color:var(--ink);box-shadow:0 10px 24px rgba(18,20,28,.12)"><div class="sub" style="margin-bottom:6px">${id && /^o\d$/.test(id) ? 'PREGUNTA PARA EMPEZAR' : 'SIGUIENTE PREGUNTA'}</div>${ask}</section>`;
  const recent = a.F.slice(-5).reverse().map(f => `<div class="li" style="cursor:default"><span><span class="tag">${f.ref}</span> ${esc(f.text.length > 140 ? f.text.slice(0, 140) + '…' : f.text)}</span></div>`).join('');
  const capture = box('Lo que te dicen', `${chk('pilot.consent', 'Tengo permiso del prospecto para transcribir (solo la transcripción lo pide)')}<div class="row" style="margin:8px 0"><select id="pkind" style="border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:#fff"><option value="notes">Nota mía</option><option value="transcript">Transcripción (lo que dijo)</option></select><select id="psrc" style="border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:#fff"><option value="manual">Fuente: manual</option><option value="local" ${ivLocal.available ? '' : 'disabled'}>Fuente: transcripción automática (no conectada)</option></select></div><div class="f" style="margin:0"><textarea id="pfeed" rows="4" maxlength="5000" placeholder="Escribe o pega lo que dijo… (Ctrl+Enter para agregar)"></textarea></div><div class="row" style="margin-top:8px;align-items:center"><button class="btn" data-pfeed>Agregar</button><span class="mu">${a.F.length} fragmentos guardados · análisis local, nada sale de esta pantalla</span></div>${recent ? `<div style="margin-top:10px"><div class="sub">ÚLTIMOS FRAGMENTOS</div>${recent}</div>` : ''}<details style="margin-top:10px"><summary class="mu">Transcripción automática</summary><p class="mu">${esc(ivLocal.why)}</p></details>`);
  const heard = box('Lo que ya escuché', `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 12px">${P.signals(a).map(([t, ok]) => `<div style="${ok ? 'font-weight:600' : 'color:var(--mute)'}">${ok ? '●' : '○'} ${t}</div>`).join('')}</div><p class="mu" style="margin-bottom:0">${a.fit ? 'Hay dolor, caso, repetición y responsable: ya se puede proponer una prueba acotada.' : 'Un piloto solo se propone si hay dolor, un caso real, que se repita y un responsable.'}</p>`);
  const known = P.known(l).map(([k, v]) => `<div><b>${k}:</b> ${esc(v.length > 200 ? v.slice(0, 200) + '…' : v)}</div>`).join('');
  const before = box('Antes de la llamada', `<details ${a.text ? '' : 'open'}><summary>Qué sabemos y cómo empezar</summary>${known}${miss.length ? `<p class="mu">Faltan en la ficha: ${miss.join(', ')}. No se inventa contexto.</p>` : ''}<div class="mu" style="margin-top:8px">${op.base ? 'Guion base (la ficha no alcanza):' : 'Tres preguntas para empezar, desde la ficha (salen una a una arriba):'}</div><ol>${op.qs.map(x => `<li style="margin:6px 0">${esc(en ? x.en : x.es)}</li>`).join('')}</ol></details>`);
  const F = [['case', 'Caso real'], ['problem', 'Problema'], ['process', 'Proceso actual'], ['limits', 'Restricciones'], ['next', 'Siguiente paso']], PF = [['flow', 'Flujo a probar'], ['success', 'Criterio de éxito'], ['owner', 'Responsable del otro equipo'], ['date', 'Fecha acordada']];
  const field = ([k, t]) => { const s = dr[k], body = s.said.map(cite).join('') + (s.infer ? `<div class="mu"><i>Inferencia (reglas, por confirmar):</i> ${esc(s.infer)}</div>` : '');
    return `<div class="f"><label>${t}</label>${body || '<div class="mu">No evaluado</div>'}${k == 'date' ? `<input type="date" data-i="pd.date" value="${esc(d['pd.date'])}">` : `<textarea data-i="pd.${k}" rows="2" maxlength="5000" placeholder="No evaluado">${esc(d['pd.' + k])}</textarea>`}${body && k != 'date' ? `<button class="btn s g" type="button" data-puse="${k}">Agregar sugerencia al borrador</button>` : ''}</div>`; };
  const showPilot = a.fit || (d['pp.level'] || 'explorando') != 'explorando';
  const draft = box('Borrador editable', `<p class="mu">Lo que dijo lleva cita y referencia; lo que infiere el sistema va aparte. Nada se rellena solo ni se inventa.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:0 16px">${F.map(field).join('')}${showPilot ? PF.map(field).join('') : ''}</div>${showPilot ? '' : '<p class="mu">Flujo, criterio, responsable y fecha aparecen cuando hay dolor, caso, repetición y responsable.</p>'}`);
  const two = (x, y) => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px;margin:14px 0">${x}${y}</div>`;
  return `${cockpit}${two(capture, `<div>${heard}${box('Nivel del piloto (interno)', `<div id="plvl">${ivLevel()}</div>`, 'margin-top:14px')}</div>`)}${before}${draft}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ivpilot],[data-pfeed],[data-pask],[data-pskip],[data-pclose],[data-plevel],[data-puse]'); if (!b) return;
  e.stopImmediatePropagation(); const a = b.dataset, again = () => ivDraw('pilot');
  if ('ivpilot' in a) { ivOpen(get(a.ivpilot)); return again(); } // reutiliza la entrevista pendiente; no marca a nadie como Entrevistado
  if ('pfeed' in a) { const kind = document.getElementById('pkind').value, src = document.getElementById('psrc').value;
    if (kind == 'transcript' && !cur.data['pilot.consent']) return toast('Marca primero el permiso del prospecto');
    if (src == 'local' && !ivLocal.available) return toast('La transcripción automática no está conectada'); ivFeed(document.getElementById('pfeed').value, src, kind); return again(); }
  if (a.pask) { ivSet('pilot.asked', ivList('pilot.asked', a.pask)); ivSet('pilot.pick', ''); return again(); }
  if (a.pskip) { ivSet('pilot.skip', ivList('pilot.skip', a.pskip)); ivSet('pilot.pick', ''); return again(); }
  if ('pclose' in a) { ivSet('no_pain', '1'); toast('Marcado en Documentación: no se identificó un problema relevante'); return again(); }
  if (a.plevel) { ivSet('pp.level', a.plevel); return again(); }
  if (a.puse) { const s = Pilot.draft(cur.data, Pilot.analyze(cur.data))[a.puse], k = 'pd.' + a.puse;
    const add = [...s.said.map(x => `Dijo: «${x.quote}»${x.cut ? '…' : ''} (${x.kind} ${x.ref})`), s.infer && `Inferencia: ${s.infer}`].filter(Boolean).join('\n');
    ivSet(k, [cur.data[k], add].filter(Boolean).join('\n')); return again(); }
}, true);
document.addEventListener('keydown', e => { if (e.target.id == 'pfeed' && e.key == 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); document.querySelector('[data-pfeed]').click(); } });
document.addEventListener('change', e => { const t = e.target, k = t.dataset?.i; if (document.getElementById('iv')?.dataset.mode != 'pilot') return;
  if (t.dataset?.ppick !== undefined) { ivSet('pilot.pick', t.value); ivDraw('pilot'); } else if (['pilot.lang', 'pilot.consent'].includes(k)) ivDraw('pilot'); });
// Si cambia algo de lo que exige «acordado», baja a «propuesto»: nunca queda acordado sin sus requisitos.
document.addEventListener('input', () => setTimeout(() => { // después del guardado normal del campo
  if (cur?.data['pp.level'] == 'acordado' && Pilot.blockers(cur.data).length) { ivSet('pp.level', 'propuesto'); toast('Ya no cumple lo necesario: vuelve a «Piloto propuesto»'); }
  const box = document.getElementById('plvl'); if (box && document.getElementById('iv').dataset.mode == 'pilot') box.innerHTML = ivLevel();
}));

// Abre la entrevista pendiente del lead, o una nueva. No se guarda nada hasta que se escriba.
function ivOpen(l, uid, fresh) {
  const i = uid ? IV.find(x => x.uid == uid) : (!fresh && ivOf(l.id).find(x => !x.data.reviewed));
  cur = i || { uid: crypto.randomUUID(), lead: l.id, data: { date: new Date().toLocaleDateString('en-CA') } };
  if (!i) ivPend = { date: cur.data.date };
  ivDraw(cur.data.summary || cur.data.done ? 'doc' : 'live');
}
const ivVal = k => esc(cur.data[k]);
const ivArea = (k, rows = 2, ph = '') => `<textarea data-i="${k}" rows="${rows}" style="min-height:0" maxlength="${k == 'transcript' ? 300000 : 5000}" placeholder="${ph}">${ivVal(k)}</textarea>`;
const ivOpts = (k, list) => `<select data-i="${k}">${list.map(([v, t]) => `<option value="${v}" ${(cur.data[k] || '') == v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
const ivScore = p => { const n = QN(p); if (n < 0) return ''; const R = ivRub(n), ps = cur.data[p + '.ps'], pe = cur.data[p + '.pe'], sc = cur.data[p + '.sc'];
  return `<div class="row" style="align-items:center;margin:6px 0"><span class="mu">Puntaje</span>${ivOpts(p + '.sc', [['', 'Sin puntuar'], ...R.map((t, i) => [String(i), i + ' · ' + t])])}${ps !== undefined && ps !== '' && (sc === undefined || sc === '') ? `<span class="tag">El agente propone ${esc(ps)}${pe ? ' · «' + esc(pe) + '»' : ''}</span><button type="button" class="btn s g" data-ivacc="${p}">Aceptar ${esc(ps)}</button>` : ''}</div>`; };
const ivBrief = (l, open) => `<details class="box" style="margin:0 0 14px" ${open ? 'open' : ''}><summary><b>Brief de la reunión</b> ${l.brief ? `<span class="tag">Sin verificar</span>${l.brief_src ? ` <span class="mu">Fuente: ${esc(l.brief_src)}</span>` : ''}` : ''}</summary>${l.brief ? `<p style="white-space:pre-wrap;font-size:15px">${esc(l.brief)}</p>` : '<p class="mu">Todavía no hay brief. El agente lo deja aquí antes de la reunión; nada se inventa.</p>'}</details>`;
const ivQuestion = (p, text) => `<div class="f"><b>${text}</b>${ivArea(p + '.a', 2, 'Respuesta')}${ivScore(p)}<details><summary class="mu">Estado, notas y referencia</summary>${ivOpts(p + '.s', IS)}${ivArea(p + '.n', 2, 'Notas del entrevistador')}${ivArea(p + '.r', 1, 'Referencia en la transcripción (minuto o frase)')}</details></div>`;
const ivCustom = () => Object.keys(cur.data).filter(k => /^c\d+\.q$/.test(k)).map(k => ivQuestion(k.slice(0, -2), esc(cur.data[k]))).join('');

function ivDraw(mode) {
  let o = document.getElementById('iv');
  if (!o) { o = document.body.appendChild(document.createElement('div')); o.id = 'iv'; o.style.cssText = 'position:fixed;inset:0;z-index:10;background:var(--bg);overflow:auto'; }
  o.dataset.mode = mode; o.hidden = false;
  const l = get(cur.lead) || { name: cur.data.lead_name, company: cur.data.company };
  const live = `<div class="row" style="align-items:center"><b id="ivclock" style="font:400 34px 'Instrument Serif',serif"></b><button class="btn" data-ivt="start">Iniciar</button><button class="btn g" data-ivt="pause">Pausar</button><button class="btn g" data-ivt="finish">Terminar</button></div><div id="ivwarn" role="status"></div>
<div class="f"><label>Notas rápidas</label>${ivArea('notes', 3)}</div>${IQ.map((q, n) => ivQuestion('q' + String(n + 1).padStart(2, '0'), `Q${String(n + 1).padStart(2, '0')}. ${q}`)).join('')}
<details class="box"><summary>Preguntas de seguimiento (opcionales)</summary>${IF.map((q, n) => ivQuestion('f' + (n + 1), q)).join('')}${ivCustom()}<div class="row"><input id="ivnewq" placeholder="Tu propia pregunta" maxlength="500" style="flex:1;border:1px solid var(--line);border-radius:10px;padding:8px 10px"><button class="btn s g" data-ivadd>Agregar</button></div></details>`;
  const doc = `<p class="mu">Para completar después de la llamada. Vacío = no evaluado. Nada se rellena solo.</p><label><input type="checkbox" data-i="no_pain" ${cur.data.no_pain ? 'checked' : ''}> No se identificó un dolor relevante</label>
<datalist id="ivpains">${[...new Set(IV.flatMap(i => [i.data.pain1, i.data.pain2]).filter(Boolean))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>
${IDOC.filter(([k]) => !ANK.has(k)).map(([k, t, rows]) => `<div class="f"><label>${t}</label>${SEL[k] ? ivOpts(k, [['', 'No evaluado'], ['Desconocido', 'Desconocido'], ...SEL[k].map(v => [v, v])]) : rows ? ivArea(k, rows) : `<input data-i="${k}" type="${k == 'date' ? 'date' : 'text'}" value="${ivVal(k)}" maxlength="5000" ${k.startsWith('pain') ? 'list="ivpains"' : ''}>`}</div>`).join('')}
<div class="f"><label>Cargar transcripción desde archivo (.txt, .md, .vtt, .srt)</label><input type="file" id="ivfile" accept=".txt,.md,.vtt,.srt,text/plain"></div>
${cur.data.transcript_original && cur.data.transcript_original != cur.data.transcript ? `<details><summary class="mu">Transcripción original</summary><p style="white-space:pre-wrap">${ivVal('transcript_original')}</p></details>` : ''}
<label><input type="checkbox" data-i="reviewed" ${cur.data.reviewed ? 'checked' : ''}> <b>Revisada por mí</b> (requiere fecha y resumen)</label>`;
  o.innerHTML = `<div style="max-width:${mode == 'pilot' ? 1120 : 760}px;margin:0 auto;padding:20px 20px 80px"><div class="row" style="justify-content:space-between;align-items:center"><div><h1>${esc(l.name)}</h1><div class="mu">${esc(l.company || '')} · ${esc(l.role || '')}</div></div><button class="btn g" data-ivclose>Cerrar</button></div>
<div class="row" style="margin:12px 0"><button class="btn s ${mode == 'live' ? '' : 'g'}" data-ivm="live">En vivo</button><button class="btn s ${mode == 'doc' ? '' : 'g'}" data-ivm="doc">Documentación</button>${inCrm(l, 'Design partners') && !cur.data.reviewed ? `<button class="btn s ${mode == 'pilot' ? '' : 'g'}" data-ivm="pilot">Piloto</button>` : ''}<span class="mu" id="ivsaved"></span></div>${ivBrief(l, !cur.data.since)}${mode == 'pilot' ? '' : ivAnalysis()}${(t => t.n ? `<p class="mu">Puntaje confirmado: <b>${t.pts} de ${t.max}</b> (${t.n} de 10 preguntas evaluadas · ${t.pct}%)</p>` : '')(ivTotals(cur.data))}${mode == 'live' ? live : mode == 'pilot' ? ivPilot(l) : doc}</div>`;
  clearInterval(ivTick); if (mode == 'live') { ivClock(); ivTick = setInterval(ivClock, 1000); }
}
const ivSecs = () => +(cur.data.sec || 0) + (cur.data.since ? Math.floor((Date.now() - cur.data.since) / 1000) : 0);
function ivClock() {
  const s = ivSecs(), c = document.getElementById('ivclock'), w = document.getElementById('ivwarn'); if (!c) return;
  c.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  w.innerHTML = s >= 1200 ? '<p class="due">20 minutos: es el límite. Cierra la conversación.</p>' : s >= 900 ? '<p style="color:var(--amber)">15 minutos: ve cerrando.</p>' : '';
}

function ivSet(k, v) {
  cur.data[k] = v; ivPend[k] = v;
  const m = /^(.+)\.a$/.exec(k);
  if (m && v && !cur.data[m[1] + '.s']) { ivSet(m[1] + '.s', 'answered'); const s = document.querySelector(`[data-i="${m[1]}.s"]`); if (s) s.value = 'answered'; }
  const st = document.getElementById('ivsaved'); if (st) st.textContent = 'Sin guardar…';
  clearTimeout(ivT); ivT = setTimeout(ivSave, 700);
}
// Guarda solo lo cambiado, en orden. Si falla, conserva el texto y reintenta.
function ivSave() {
  clearTimeout(ivT);
  const c = cur;
  return ivQ = ivQ.then(async () => {
    if (!Object.keys(ivPend).length) return;
    const data = ivPend; ivPend = {};
    await flush();
    const r = await fetch('/api/interviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: c.uid, lead: c.lead, data }) }).catch(() => null);
    const st = document.getElementById('ivsaved');
    if (r?.ok) { if (!IV.includes(c)) IV.push(c); if (st) st.textContent = 'Guardado'; return view(); }
    const error = r && (await r.json().catch(() => ({}))).error;
    if (r?.status == 400 || r?.status == 403 || r?.status == 409) { delete data.reviewed; c.data.reviewed = ''; if (data['pp.level']) { delete data['pp.level']; c.data['pp.level'] = ''; } if (r.status == 409) for (const k in data) if (Pilot.PILOT_KEYS.test(k)) delete data[k]; const box = document.querySelector('[data-i="reviewed"]'); if (box) box.checked = false; toast(error || 'No se guardó'); }
    ivPend = { ...data, ...ivPend };
    if (st) st.textContent = r?.status == 401 ? 'Sesión vencida: entra en otra pestaña; tu texto sigue aquí' : 'No se guardó · reintentando';
    if (Object.keys(ivPend).length) { clearTimeout(ivT); ivT = setTimeout(ivSave, 4000); }
  });
}
function ivStop(finish) {
  const s = ivSecs(); ivSet('sec', String(s)); ivSet('since', '');
  if (finish) { ivSet('done', '1'); ivSet('duration', String(Math.round(s / 60))); }
}

document.addEventListener('input', e => { const k = e.target.dataset?.i; if (k) ivSet(k, e.target.type == 'checkbox' ? (e.target.checked ? '1' : '') : e.target.value); });
document.addEventListener('change', e => {
  if (e.target.id != 'ivfile') return; const file = e.target.files[0]; if (!file) return;
  file.text().then(t => { const all = [cur.data.transcript, t].filter(Boolean).join('\n\n'); if (all.length > 300000) return toast('Transcripción demasiado larga (máximo 300.000)'); ivSet('transcript', all); ivDraw('doc'); });
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-iv],[data-ivnew],[data-ivm],[data-ivt],[data-ivadd],[data-ivclose],[data-ivev],[data-ivacc]'); if (!b) return;
  e.stopImmediatePropagation(); const a = b.dataset;
  if (a.iv) { const i = IV.find(x => x.uid == a.iv); return ivOpen({ id: i.lead }, i.uid); }
  if (a.ivnew) return ivOpen(get(a.ivnew), null, true);
  if (a.ivm) return ivDraw(a.ivm);
  if (a.ivacc) { ivSet(a.ivacc + '.sc', cur.data[a.ivacc + '.ps']); return ivDraw(document.getElementById('iv').dataset.mode); }
  if (a.ivt == 'start') { if (!cur.data.since) ivSet('since', String(Date.now())); return ivClock(); }
  if (a.ivt == 'pause') { ivStop(); return ivClock(); }
  if (a.ivt == 'finish') { ivStop(true); return ivDraw('doc'); }
  if ('ivadd' in a) { const q = document.getElementById('ivnewq').value.trim(); if (!q) return; ivSet(`c${Date.now()}.q`, q); ivDraw('live'); document.querySelector('#iv details.box').open = true; return; }
  if ('ivclose' in a && !IV.includes(cur) && Object.keys(ivPend).join() == 'date') ivPend = {};
  if ('ivclose' in a) return ivSave().then(() => {
    if (Object.keys(ivPend).length) return toast('Aún no se guardó; no cierro para no perder el texto');
    clearInterval(ivTick); document.getElementById('iv').hidden = true; view(); if (open && open != 'val') drawer(get(open));
  });
  const i = IV.find(x => x.uid == a.ivev), d = i.data;
  vform('evidence', null, { title: `Entrevista · ${d.lead_name} · ${d.date}`, date: d.date, type: 'Entrevista de descubrimiento', authors: d.lead_name, segment: d.segment, reference: d.recording, summary: d.summary, contacts: get(i.lead) ? [i.lead] : [] });
}, true);
addEventListener('focus', () => { if (document.getElementById('iv')?.hidden !== false) ivLoad(); });
addEventListener('beforeunload', e => { if (Object.keys(ivPend).length && IV.includes(cur)) e.preventDefault(); });

// Análisis: solo entrevistas revisadas. El interés general no cuenta como validación.
function ivStats(segment) {
  const all = IV.filter(i => !segment || i.data.segment == segment), R = all.filter(i => i.data.reviewed);
  const uniq = f => new Set(R.map(f).filter(Boolean)).size;
  const card = (t, v, s) => `<div class="kpi"><div class="sub">${t}</div><b>${v}</b><div class="mu">${s}</div></div>`;
  const box = (t, h, w = '') => `<section class="box ${w}"><h2>${t}</h2>${h || '<div class="mu">Sin datos.</div>'}</section>`;
  const count = list => Object.entries(list.filter(Boolean).reduce((m, v) => (m[v] = (m[v] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).map(([v, n]) => `<div class="li"><span>${esc(v)}</span><b>${n}</b></div>`).join('');
  const said = k => R.filter(i => i.data[k]).map(i => `<div class="li"><span><b>${esc(i.data.lead_name)}</b> ${esc(i.data[k])}</span></div>`).join('');
  const n = (L, f) => L.filter(i => f(i.data)).length;
  const com = [['Con presupuesto', d => d.budget == 'Sí'], ['Dispuestos a pagar', d => (d.wtp || '').startsWith('Sí')], ['Compromiso concreto', d => d.interest == 'Compromiso concreto'], ['Design partner: sí', d => d.dp_interest == 'Sí']];
  const pains = L => L.flatMap(i => [i.data.pain1, i.data.pain2].map(p => (p || '').trim().toLowerCase()));
  const segs = [...new Set(R.map(i => i.data.segment || 'Sin segmento'))];
  return `<div class="kpis">${card('Personas entrevistadas', uniq(i => i.lead), 'meta: 50 · solo revisadas')}${card('Organizaciones', uniq(i => (i.data.company || '').trim().toLowerCase()), 'únicas')}${card('Sin dolor relevante', n(R, d => d.no_pain), 'de ' + R.length + ' revisadas')}${card('Pendientes de revisar', all.length - R.length, 'no cuentan abajo')}</div><div class="grid">
${box('Dolores recurrentes', count(pains(R)))}${box('Cómo surgió el dolor principal', count(R.map(i => i.data.mention)))}
${['frequency', 'severity', 'urgency'].map((k, x) => box(['Frecuencia', 'Severidad', 'Urgencia'][x], count(R.map(i => i.data[k] || NE[0])))).join('')}
${box('Impacto económico', said('impact'))}${box('Soluciones actuales y límites', said('solutions'))}${box('Competidores', said('competitors'))}
${box('Evidencia comercial', com.map(([t, f]) => `<div class="li"><span>${t}</span><b>${n(R, f)}</b></div>`).join('') + `<div class="mu">Interés general (no es validación): ${n(R, d => d.interest == 'Interés general')}</div>`)}${box('Interés en design partner', count(R.map(i => i.data.dp_interest || NE[0])))}
${box('Por segmento', R.length ? `<table class="mini"><thead><tr><th>Segmento<th>Entrevistas<th>Sin dolor<th>Severidad alta o crítica${com.map(c => '<th>' + c[0]).join('')}</tr></thead><tbody>${segs.map(s => { const L = R.filter(i => (i.data.segment || 'Sin segmento') == s); return `<tr><td>${esc(s)}<td>${L.length}<td>${n(L, d => d.no_pain)}<td>${n(L, d => ['Alta', 'Crítica'].includes(d.severity))}${com.map(c => '<td>' + n(L, c[1])).join('')}</tr>`; }).join('')}</tbody></table>` : '', 'w')}
${box('Entrevistas', all.map(i => `<div class="li"><button class="btn s g" data-iv="${i.uid}">${esc(i.data.lead_name || 'Abrir')} · ${esc(i.data.date)}</button><span class="tag">${i.data.reviewed ? 'Revisada' : 'Borrador'}</span>${i.data.reviewed ? `<button class="btn s g" data-ivev="${i.uid}">Pasar a evidencia</button>` : ''}</div>`).join(''), 'w')}</div>`;
}
