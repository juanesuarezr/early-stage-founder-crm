// Oportunidades comerciales (records kind 'deal') para la llave de agente: leer, crear y avanzar; nunca valor, probabilidad ni cierre.
const crypto = require('crypto');
const A = require('./agentrec');
const CLOSED = ['Ganado', 'Perdido'], TYPES = ['Reunión', 'Llamada', 'Correo', 'Nota', 'Tarea'];
const STAGES = ['Prospecto', 'Contactado', 'Discovery', 'Calificado', 'Propuesta o piloto', 'Negociación', 'Ganado', 'Perdido']; // shortcut: igual que DEF.stages de mods.js; unificar si se vuelve a cambiar la lista por defecto
const EDIT = ['etapa', 'notes', 'next', 'nextdate', 'followup'], NEW = ['contact', 'name', ...EDIT];
const LIM = { name: 200, next: 500, notes: 20000, etapa: 60, nextdate: 10 };

const stages = async db => { const [c] = await db("select data from records where uid = 'main' and kind = 'config'"); const s = c?.data?.stages; return Array.isArray(s) && s.length && s.every(x => typeof x === 'string') ? s : STAGES; };

async function handle(db, record, who, method, uid, q, body, send) {
  const bad = (error, code = 400) => send(code, { error });
  const rows = await A.list(db, 'deal');
  if (method === 'GET') {
    if (uid) { const d = rows.find(x => x.uid === uid); return d ? send(200, d) : bad('La oportunidad no existe', 404); }
    const c = q.get('contact'), e = q.get('etapa');
    return send(200, { deals: rows.filter(d => (!c || String(d.contact) === c) && (!e || d.etapa === e)) });
  }
  const st = await stages(db);
  const err0 = body && body.etapa !== undefined && !st.includes(body.etapa) ? 'etapa inválida; usa una de: ' + st.join(', ') : null;
  if (method === 'POST' && !uid) {
    const err = A.check(body, NEW, LIM, ['nextdate']) || err0; if (err) return bad(err);
    if (!Number.isSafeInteger(body.contact) || !String(body.name || '').trim()) return bad('contact (id numérico) y name son obligatorios');
    if (CLOSED.includes(body.etapa)) return bad('El agente no crea oportunidades Ganadas ni Perdidas', 403);
    const [lead] = await db('select data from leads where id = $1', [body.contact]);
    if (!lead) return bad('El contacto no existe', 404);
    const dup = rows.find(d => d.contact === body.contact && !CLOSED.includes(d.etapa));
    if (dup) return send(409, { error: 'Ese contacto ya tiene una oportunidad abierta: actualízala con PATCH', uid: dup.uid, etapa: dup.etapa });
    const data = { name: body.name.trim(), contact: body.contact, etapa: body.etapa || st[0], moneda: 'USD', source: 'agente', last_by: who };
    for (const k of ['notes', 'next', 'nextdate']) if (body[k]) data[k] = body[k];
    if (body.followup !== undefined) { const l = A.addLog([], body.followup, TYPES, who); if (l.error) return bad(l.error); data.log = l.log; }
    const id = 'deal-' + crypto.randomBytes(6).toString('hex');
    await db("insert into records (uid, kind, data) values ($1, 'deal', $2)", [id, JSON.stringify(data)]);
    await record(who, body.contact, { deal_created: id });
    return send(201, { uid: id, ...data, changed: Object.keys(body).filter(k => k !== 'contact') });
  }
  if (method === 'PATCH' && uid) {
    const err = A.check(body, EDIT, LIM, ['nextdate']) || err0; if (err) return bad(err);
    if (!Object.keys(body).length) return bad('Nada que actualizar');
    const old = rows.find(x => x.uid === uid); if (!old) return bad('La oportunidad no existe', 404);
    if (CLOSED.includes(old.etapa)) return bad('La oportunidad está cerrada (' + old.etapa + '): solo la persona dueña la cambia', 403);
    const { followup, ...set } = body;
    if (set.etapa !== undefined) {
      if (CLOSED.includes(set.etapa)) return bad('Ganado y Perdido los decide solo la persona dueña (piden fecha de cierre, valor final o motivo)', 403);
      if (st.indexOf(set.etapa) < st.indexOf(old.etapa)) return bad('El agente solo avanza la etapa; no la retrocede (' + old.etapa + ' → ' + set.etapa + ')', 409);
    }
    if (set.notes !== undefined) { const n = A.addNote(old.notes, set.notes, who); if (n === null) delete set.notes; else { if (n.length > LIM.notes * 2) return bad('Las notas de la oportunidad ya son demasiado largas', 409); set.notes = n; } }
    if (followup !== undefined) { const l = A.addLog(old.log, followup, TYPES, who); if (l.error) return bad(l.error); if (l.added) set.log = l.log; }
    const changed = A.diff(old, set);
    if (!changed.length) return send(200, { ...old, changed: [] });   // idempotente: nada que escribir
    set.last_by = who;
    if (!(await A.save(db, uid, 'deal', old, set))) return bad('La oportunidad cambió mientras la actualizabas: léela de nuevo', 409);
    await record(who, old.contact ?? null, { deal: uid, changed, ...(set.notes ? { notes: '(agregada)' } : {}) });
    return send(200, { ...old, ...set, uid, changed: changed.map(k => k === 'log' ? 'followup' : k) });
  }
  return bad('método', 405);
}
module.exports = { handle };
