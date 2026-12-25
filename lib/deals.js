// Sales opportunities (records kind 'deal') for the agent key: read, create and advance; never value, probability or close.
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
    if (uid) { const d = rows.find(x => x.uid === uid); return d ? send(200, d) : bad('The opportunity does not exist', 404); }
    const c = q.get('contact'), e = q.get('etapa');
    return send(200, { deals: rows.filter(d => (!c || String(d.contact) === c) && (!e || d.etapa === e)) });
  }
  const st = await stages(db);
  const err0 = body && body.etapa !== undefined && !st.includes(body.etapa) ? 'invalid etapa; use one of: ' + st.join(', ') : null;
  if (method === 'POST' && !uid) {
    const err = A.check(body, NEW, LIM, ['nextdate']) || err0; if (err) return bad(err);
    if (!Number.isSafeInteger(body.contact) || !String(body.name || '').trim()) return bad('contact (numeric id) and name are required');
    if (CLOSED.includes(body.etapa)) return bad('The agent does not create Won or Lost opportunities', 403);
    const [lead] = await db('select data from leads where id = $1', [body.contact]);
    if (!lead) return bad('The contact does not exist', 404);
    const dup = rows.find(d => d.contact === body.contact && !CLOSED.includes(d.etapa));
    if (dup) return send(409, { error: 'That contact already has an open opportunity: update it with PATCH', uid: dup.uid, etapa: dup.etapa });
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
    if (!Object.keys(body).length) return bad('Nothing to update');
    const old = rows.find(x => x.uid === uid); if (!old) return bad('The opportunity does not exist', 404);
    if (CLOSED.includes(old.etapa)) return bad('The opportunity is closed (' + old.etapa + '): only the owner changes it', 403);
    const { followup, ...set } = body;
    if (set.etapa !== undefined) {
      if (CLOSED.includes(set.etapa)) return bad('Won and Lost are decided only by the owner (they need a close date, final value or reason)', 403);
      if (st.indexOf(set.etapa) < st.indexOf(old.etapa)) return bad('The agent only advances the stage; it does not move it back (' + old.etapa + ' → ' + set.etapa + ')', 409);
    }
    if (set.notes !== undefined) { const n = A.addNote(old.notes, set.notes, who); if (n === null) delete set.notes; else { if (n.length > LIM.notes * 2) return bad('The opportunity notes are already too long', 409); set.notes = n; } }
    if (followup !== undefined) { const l = A.addLog(old.log, followup, TYPES, who); if (l.error) return bad(l.error); if (l.added) set.log = l.log; }
    const changed = A.diff(old, set);
    if (!changed.length) return send(200, { ...old, changed: [] });   // idempotent: nothing to write
    set.last_by = who;
    if (!(await A.save(db, uid, 'deal', old, set))) return bad('The opportunity changed while you were updating it: read it again', 409);
    await record(who, old.contact ?? null, { deal: uid, changed, ...(set.notes ? { notes: '(agregada)' } : {}) });
    return send(200, { ...old, ...set, uid, changed: changed.map(k => k === 'log' ? 'followup' : k) });
  }
  return bad('método', 405);
}
module.exports = { handle };
