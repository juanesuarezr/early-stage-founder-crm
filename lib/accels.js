// Accelerators and programs (records kind 'accel') for the agent key. A status only changes with a source and verification date;
// investment, terms and confidence are never written, and an acceptance is never presumed.
const crypto = require('crypto');
const A = require('./agentrec');
const STATES = ['Por investigar', 'Elegible', 'Preparando aplicación', 'Aplicada', 'Entrevista', 'Aceptada', 'Rechazada', 'Retirada', 'Pausada'];   // shortcut: igual que MOD.Aceleradoras.st de mods.js
const TYPES = ['Nota', 'Correo', 'Pregunta recibida', 'Respuesta enviada', 'Entrevista'];
const DEF_CHECKLIST = ['Resumen de la empresa', 'Problema y solución', 'Equipo', 'Tracción (solo lo verificable)', 'Demo o video', 'Deck', 'Cap table'];
const DATES = ['applied', 'deadline', 'verified', 'nextdate'];
const EDIT = ['estado', 'applied', 'deadline', 'loc', 'cohorts', 'source', 'verified', 'notes', 'next', 'nextdate', 'followup'], NEW = ['name', ...EDIT];
const LIM = { name: 200, loc: 200, cohorts: 200, source: 500, notes: 20000, next: 500, estado: 40 };
const key = d => A.nrm(d.name) + '|' + A.nrm(d.cohorts);

// Returns the verified-decision rule error, or null.
const decisionError = b => {
  if (typeof b.source !== 'string' || b.source.trim().length < 3) return 'To change the status, give the source: a link or a reference to the email or page where it is recorded';
  if (!A.DATE.test(b.verified || '') || b.verified > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) return 'To change the status, give the date you verified the source (verified, YYYY-MM-DD, not in the future)';
  return null;
};

async function handle(db, record, who, method, uid, q, body, send) {
  const bad = (error, code = 400) => send(code, { error });
  const rows = await A.list(db, 'accel');
  if (method === 'GET') {
    if (uid) { const d = rows.find(x => x.uid === uid); return d ? send(200, d) : bad('The program does not exist', 404); }
    const e = q.get('estado'), t = A.nrm(q.get('q'));
    return send(200, { total: rows.length, accelerators: rows.filter(d => (!e || d.estado === e) && (!t || A.nrm([d.name, d.cohorts, d.loc].join(' ')).includes(t))) });
  }
  const err0 = body && body.estado !== undefined && !STATES.includes(body.estado) ? 'invalid estado; use one of: ' + STATES.join(', ') : null;
  const now = new Date().toISOString();
  if (method === 'POST' && !uid) {
    const err = A.check(body, NEW, LIM, DATES) || err0; if (err) return bad(err);
    if (!String(body.name || '').trim()) return bad('name (program) is required');
    const estado = body.estado || STATES[0];
    if (estado !== STATES[0]) { const e = decisionError(body); if (e) return bad(e); }
    const dup = rows.find(d => key(d) === key(body));
    if (dup) return send(409, { error: 'That program and cohort already exist: update it with PATCH', uid: dup.uid, estado: dup.estado });
    const [c] = await db("select data from records where uid = 'main' and kind = 'config'"), list = Array.isArray(c?.data?.accelList) ? c.data.accelList : DEF_CHECKLIST;
    const data = { name: body.name.trim(), estado, checklist: list.filter(x => typeof x === 'string').map(t => ({ t, done: false })), last_by: who };
    for (const k of ['applied', 'deadline', 'loc', 'cohorts', 'source', 'verified', 'notes', 'next', 'nextdate']) if (body[k]) data[k] = k === 'notes' ? A.addNote('', body[k], who) : body[k];
    if (estado !== STATES[0]) data.decisions = [{ estado, source: body.source.trim(), verified: body.verified, at: now, by: who }];
    if (body.followup !== undefined) { const l = A.addLog([], body.followup, TYPES, who); if (l.error) return bad(l.error); data.log = l.log; }
    const id = 'accel-' + crypto.randomBytes(6).toString('hex');
    await db("insert into records (uid, kind, data) values ($1, 'accel', $2)", [id, JSON.stringify(data)]);
    await record(who, null, { accel_created: id, name: data.name });
    return send(201, { uid: id, ...data, changed: Object.keys(body) });
  }
  if (method === 'PATCH' && uid) {
    const err = A.check(body, EDIT, LIM, DATES) || err0; if (err) return bad(err);
    if (!Object.keys(body).length) return bad('Nothing to update');
    const old = rows.find(x => x.uid === uid); if (!old) return bad('The program does not exist', 404);
    const { followup, ...set } = body;
    const moves = set.estado !== undefined && set.estado !== old.estado;
    if (moves) { const e = decisionError(set); if (e) return bad(e); }
    else delete set.estado;   // same status: nothing to decide
    if (set.notes !== undefined) { const n = A.addNote(old.notes, set.notes, who); if (n === null) delete set.notes; else { if (n.length > LIM.notes * 2) return bad('The program notes are already too long', 409); set.notes = n; } }
    if (followup !== undefined) { const l = A.addLog(old.log, followup, TYPES, who); if (l.error) return bad(l.error); if (l.added) set.log = l.log; }
    if (moves) set.decisions = [...(old.decisions || []), { estado: set.estado, source: set.source.trim(), verified: set.verified, at: now, by: who }];
    const changed = A.diff(old, set);
    if (!changed.length) return send(200, { ...old, changed: [] });
    set.last_by = who;
    if (!(await A.save(db, uid, 'accel', old, set))) return bad('The program changed while you were updating it: read it again', 409);
    await record(who, null, { accel: uid, name: old.name, changed: changed.filter(k => k !== 'decisions'), ...(moves ? { estado: `${old.estado} → ${set.estado}`, source: set.source } : {}) });
    return send(200, { ...old, ...set, uid, changed: changed.map(k => k === 'log' ? 'followup' : k) });
  }
  return bad('método', 405);
}
module.exports = { handle, STATES };
