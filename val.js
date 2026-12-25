// Market validation screen (no data here: everything comes from /api/validation with a session).
const VT = ['Investigación secundaria', 'Entrevista de descubrimiento', 'Prueba de concepto', 'Piloto', 'Pago real'];
let V = null, vsub = 'Resumen', VF = { type: '', min: '', from: '', to: '', segment: '' };
const vof = k => V.filter(r => r.kind === k), vid = id => V.find(r => r.id == id);
const vload = () => fetch('/api/validation').then(r => { if (r.status == 401) return location.reload(); if (!r.ok) return toast('No se pudo cargar'); return r.json().then(d => { V = d.rows; vdraw(); }); });
const vopts = (list, sel, empty) => (empty != null ? `<option value="">${empty}</option>` : '') + list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
function vdraw() {
  if (!V) { $('val').innerHTML = '<div class="empty">Cargando…</div>'; return vload(); }
  const ev = vof('evidence').filter(e => (!VF.type || e.type == VF.type) && (VF.min === '' || e.strength >= +VF.min) && (!VF.from || e.date >= VF.from) && (!VF.to || e.date <= VF.to) && (!VF.segment || e.segment == VF.segment));
  const evs = new Set(ev.map(e => e.id)), sig = vof('signal').filter(s => evs.has(s.evidence)), sids = new Set(sig.map(s => s.id)), links = vof('link').filter(l => sids.has(l.signal)), hyp = vof('hypothesis');
  const linksOf = h => links.filter(l => l.hypothesis == h.id), direct = h => linksOf(h).some(l => vid(l.signal).nature == 'Directa');
  const src = l => { const s = vid(l.signal), e = vid(s.evidence); return `<button class="li" data-v="ev" data-id="${e.id}"><span><b>${esc(s.author)}</b> ${esc(s.observation)}<br><span class="mu">${esc(e.title)} · ${s.nature} · ${esc(l.why)}</span></span></button>`; };
  const hcard = h => { const L = linksOf(h), side = st => L.filter(l => l.stance == st);
    return `<section class="box w"><div class="row" style="justify-content:space-between"><h2>${esc(h.title)}</h2><span class="row"><span class="tag">${h.status}</span><button class="btn s g" data-v="edit" data-kind="hypothesis" data-id="${h.id}">Editar</button><button class="btn s g" data-v="edit" data-kind="link" data-h="${h.id}">+ Vincular señal</button></span></div>
<div class="mu"><b>Criterio de éxito:</b> ${esc(h.criterion) || 'sin definir'} · <b>Prueba que falta:</b> ${esc(h.missing) || 'sin definir'}</div>
<div class="grid">${['apoya', 'contradice', 'indirecta', 'no concluye'].map(st => `<div><div class="sub">${st} · ${side(st).length}</div>${side(st).map(l => `<div class="row">${src(l)}<button class="btn s g" data-v="edit" data-kind="link" data-id="${l.id}">Editar vínculo</button></div>`).join('') || '<div class="mu">—</div>'}</div>`).join('')}</div></section>`; };
  const group = (t, L) => `<section class="box"><h2>${t} · ${L.length}</h2>${L.map(h => `<div class="li"><span><b>${esc(h.title)}</b></span><span class="tag">${h.status}</span></div>`).join('') || '<div class="mu">Ninguna.</div>'}</section>`;
  const next = hyp.find(h => h.next);
  const segs = [...new Set([...vof('evidence').map(e => e.segment), ...IV.map(i => i.data.segment)].filter(Boolean))];
  let body;
  if (vsub == 'Resumen') body = `<div class="grid"><section class="box w"><h2>Próximo experimento</h2>${next ? `<b>${esc(next.title)}</b><p>${esc(next.missing) || 'Falta describir la prueba.'}</p><div class="mu">Criterio de éxito: ${esc(next.criterion) || 'sin definir'}</div>` : '<div class="mu">Marca una hipótesis como próximo experimento.</div>'}</section>
${group('Con evidencia directa', hyp.filter(direct))}${group('Solo señales secundarias', hyp.filter(h => !direct(h) && linksOf(h).length))}${group('Sin señales con este filtro', hyp.filter(h => !linksOf(h).length))}</div>`;
  else if (vsub == 'Hipótesis') body = `<p><button class="btn" data-v="edit" data-kind="hypothesis">+ Hipótesis</button></p><div class="grid">${hyp.map(hcard).join('') || '<div class="empty">Todavía no hay hipótesis.</div>'}</div>`;
  else if (vsub == 'Entrevistas') body = ivStats(VF.segment);
  else body = `<p><button class="btn" data-v="edit" data-kind="evidence">+ Evidencia</button></p><div class="grid">${ev.map(e => `<section class="box w" id="ev${e.id}"><div class="row" style="justify-content:space-between"><h2>${esc(e.title)}</h2><span class="row"><button class="btn s g" data-v="edit" data-kind="evidence" data-id="${e.id}">Editar</button><button class="btn s g" data-v="edit" data-kind="signal" data-e="${e.id}">+ Señal</button></span></div>
<div class="sub">${e.date} · ${e.type} · fuerza ${e.strength}/10 · ${esc(e.segment) || 'sin segmento'}</div><p>${esc(e.summary)}</p><div class="mu">Autores: ${esc(e.authors) || '—'}<br>Referencia: ${/^https?:\/\//.test(e.reference) ? `<a target="_blank" rel="noopener" href="${esc(e.reference)}">${esc(e.reference)}</a>` : esc(e.reference) || '—'}<br>Sesgos: ${esc(e.biases) || '—'}<br>Limitaciones: ${esc(e.limitations) || '—'}</div>
<div class="row">${(e.contacts || []).map(c => { const l = get(c); return l ? `<button class="btn s g" data-open="${c}">${esc(l.name)}</button>` : ''; }).join('')}</div>
${sig.filter(s => s.evidence == e.id).map(s => `<div class="li"><span><b>${esc(s.author)}</b> ${esc(s.observation)}<br><span class="mu">${s.nature} · ${esc(s.reference)}</span></span><button class="btn s g" data-v="edit" data-kind="signal" data-id="${s.id}">Editar</button></div>`).join('')}</section>`).join('') || '<div class="empty">No hay evidencias con este filtro.</div>'}</div>`;
  $('val').innerHTML = `<div class="row" style="margin:12px 0">${['Resumen', 'Hipótesis', 'Evidencias', 'Entrevistas'].map(s => `<button class="chip ${s == vsub ? 'on' : ''}" data-v="sub" data-s="${s}">${s}</button>`).join('')}</div>
<div class="bar" style="padding:0"><select data-f="type">${vopts(VT, VF.type, 'Toda fuente')}</select><select data-f="min">${vopts([0, 2, 4, 6, 8].map(n => [n, 'Fuerza ' + n + '+']), VF.min, 'Toda fuerza')}</select><label class="mu">Desde <input type="date" data-f="from" value="${VF.from}"></label><label class="mu">Hasta <input type="date" data-f="to" value="${VF.to}"></label><select data-f="segment">${vopts(segs, VF.segment, 'Todo segmento')}</select></div>${body}`;
}
function vform(kind, r, preset) {
  const d = r || preset, f = (name, label, html) => `<div class="f"><label>${label}</label>${html}</div>`;
  const inp = (n, l, type = 'text') => f(n, l, `<input name="${n}" type="${type}" value="${esc(d[n])}">`);
  const area = (n, l) => f(n, l, `<textarea name="${n}" rows="3" maxlength="5000">${esc(d[n])}</textarea>`);
  const sel = (n, l, list, empty) => f(n, l, `<select name="${n}">${vopts(list, d[n], empty)}</select>`);
  const fields = {
    evidence: () => inp('title', 'Título') + inp('date', 'Fecha', 'date') + sel('type', 'Tipo de fuente', VT) + inp('authors', 'Autores o participantes') + inp('segment', 'Segmento') + inp('reference', 'Enlace o referencia') + area('summary', 'Resumen') + area('biases', 'Sesgos') + area('limitations', 'Limitaciones') + inp('strength', 'Fuerza (0 a 10)', 'number') +
      f('contacts', 'Contactos vinculados (ids ya marcados; agrega por nombre exacto)', `<input name="contactNames" value="${esc((d.contacts || []).map(c => get(c)?.name).filter(Boolean).join('; '))}" placeholder="Nombre uno; Nombre dos">`),
    signal: () => inp('author', 'Autor') + area('observation', 'Observación') + inp('reference', 'Referencia') + sel('nature', 'Naturaleza de la evidencia', ['Secundaria', 'Directa']),
    hypothesis: () => area('title', 'Hipótesis') + sel('status', 'Estado (manual)', ['Sin validar', 'En prueba', 'Validada', 'Refutada']) + area('criterion', 'Criterio de éxito') + area('missing', 'Qué prueba concreta falta') + `<label><input type="checkbox" name="next" ${d.next ? 'checked' : ''}> Es el próximo experimento</label>`,
    link: () => sel('signal', 'Señal', vof('signal').map(s => [s.id, s.author + ': ' + s.observation.slice(0, 80)])) + sel('hypothesis', 'Hipótesis', vof('hypothesis').map(h => [h.id, h.title])) + sel('stance', 'La señal', ['apoya', 'contradice', 'indirecta', 'no concluye']) + area('why', 'Por qué'),
  };
  open = 'val';
  $('dr').innerHTML = `<form id="vf" data-kind="${kind}" data-id="${r?.id || ''}" data-e="${d.evidence || ''}">${fields[kind]()}<div class="row"><button class="btn">Guardar</button><button type="button" class="btn s g" id="x">Cerrar</button>${kind == 'link' && r ? `<button type="button" class="btn s g" data-v="unlink" data-id="${r.id}">Quitar vínculo</button>` : ''}</div></form>`;
  $('dr').classList.add('on');
}
const vpost = body => fetch('/api/validation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => {
  if (r.status == 401) return location.reload();
  if (!r.ok) return toast((await r.json().catch(() => ({}))).error || 'No se guardó');
  $('dr').classList.remove('on'); open = null; toast('Guardado'); await vload();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b) return;
  e.stopImmediatePropagation(); const a = b.dataset;
  if (a.v == 'sub') { vsub = a.s; return vdraw(); }
  if (a.v == 'ev') { vsub = 'Evidencias'; VF = { type: '', min: '', from: '', to: '', segment: '' }; vdraw(); return document.getElementById('ev' + a.id)?.scrollIntoView(); }
  if (a.v == 'unlink') return vpost({ kind: 'link', id: +a.id, remove: true });
  vform(a.kind, a.id ? vid(a.id) : null, { evidence: a.e, hypothesis: a.h });
});
document.addEventListener('change', e => { const k = e.target.dataset?.f; if (k) { VF[k] = e.target.value; vdraw(); } });
document.addEventListener('submit', e => {
  if (e.target.id != 'vf') return; e.preventDefault();
  const f = e.target, data = Object.fromEntries(new FormData(f)), kind = f.dataset.kind;
  if (kind == 'hypothesis') data.next = !!f.elements.next.checked;
  if (kind == 'signal') data.evidence = f.dataset.e;
  if (kind == 'evidence') {
    const names = data.contactNames.split(';').map(s => s.trim()).filter(Boolean); delete data.contactNames;
    data.contacts = [];
    for (const n of names) { const m = S.leads.filter(l => l.name === n); if (m.length != 1) return toast(`"${n}": ${m.length ? 'hay varios' : 'no existe'} con ese nombre exacto`); data.contacts.push(m[0].id); }
  }
  vpost({ kind, id: +f.dataset.id || undefined, data });
});
