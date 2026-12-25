// Entrevistas de descubrimiento: tabla aparte; nunca se borran. Campos planos de texto para guardar solo lo que cambia.
const TEMPLATE = 'v2-10q';
const PILOT = /^(pilot|pd|pp|pq)\./; // campos del Modo Piloto
let ready;
async function handle(db, who, method, body, send, strict) {   // strict: la conexión de Claude/ChatGPT (MCP) conserva las reglas estrictas
  ready ||= db(require('./schema').interviews).catch(e => { ready = null; throw e; });
  await ready;
  // shortcut: la lista trae las transcripciones; separarlas si se acerca a 4.5 MB (límite de Vercel).
  if (method === 'GET') return send(200, { rows: (await db('select uid, lead_id, data from interviews order by created_at')).map(r => ({ uid: r.uid, lead: r.lead_id, data: r.data })) });
  const { uid, lead, data } = body || {};
  const bad = error => send(400, { error });
  if (!/^[a-z0-9-]{8,40}$/.test(uid || '') || !data || typeof data !== 'object') return bad('Datos inválidos');
  for (const [k, v] of Object.entries(data))
    if (!/^[a-z0-9_.]{1,30}$/.test(k) || typeof v !== 'string' || v.length > (k === 'transcript' ? 300000 : 5000) || ['template', 'by', 'transcript_original', 'lead_name', 'company'].includes(k)) return bad(`Campo inválido o demasiado largo: ${k}`);
  for (const [k, v] of Object.entries(data)) if (/\.(sc|ps)$/.test(k) && !/^[0-3]?$/.test(v)) return bad(`Puntaje inválido en ${k}: usa 0 a 3`);
  const [old] = await db('select uid, lead_id, data from interviews where uid = $1', [uid]);
  const change = { ...data, by: who };
  if (who !== 'pantalla') { // el agente puede editar y pisar (también las revisadas, que vuelven a pendiente), pero no confirma puntajes (.sc); vía MCP no pisa ni toca revisadas
    if (Object.keys(data).some(k => /\.sc$/.test(k))) return send(403, { error: 'Solo la cuenta principal confirma puntajes (.sc); el agente propone con .ps' });
    if (strict && who === 'agente' && old?.data.reviewed) return send(403, { error: 'La entrevista ya está revisada: el agente no la modifica' });
    const clash = !strict || who !== 'agente' ? [] : Object.keys(data).filter(k => !k.startsWith('ag.') && String(old?.data[k] || '').trim() && old.data[k] !== data[k]);
    if (clash.length) return send(409, { error: 'El agente no sobrescribe lo que ya está escrito', conflict: clash });
  }
  if (who !== 'pantalla') { // solo la persona dueña marca como revisada; si el agente edita, vuelve a pendiente
    if (data.reviewed) return send(403, { error: 'Solo una persona con la cuenta principal puede marcar Revisada' });
    change.reviewed = '';
  }
  const next = { ...old?.data, ...change };
  // Modo Piloto: una entrevista revisada no se toca desde aquí, y «acordado» exige todo y solo lo marca la persona dueña.
  if (old?.data.reviewed && Object.keys(data).some(k => PILOT.test(k))) return send(409, { error: 'La entrevista ya está revisada: no se edita desde Piloto' });
  if (next['pp.level'] === 'acordado') {
    const t = k => String(next[k] || '').trim();
    if (who !== 'pantalla' || !t('pp.confirmed') || !t('pp.validated') || !t('pd.flow') || !t('pd.owner') || !/^\d{4}-\d{2}-\d{2}$/.test(t('pd.date'))) return bad('Piloto acordado necesita confirmación del prospecto, flujo, responsable, fecha y tu validación');
  }
  if (next.reviewed) {
    if (!next.date || !(next.summary || '').trim()) return bad('Para marcar Revisada faltan la fecha y el resumen');
    if (next.transcript && !next.transcript_original) change.transcript_original = next.transcript;
  }
  if (!old) {
    const [l] = Number.isInteger(lead) ? await db('select data from leads where id = $1', [lead]) : [];
    if (!l) return bad('El lead no existe');
    Object.assign(change, { template: TEMPLATE, lead_name: l.data.name || '', company: l.data.company || '' });
  }
  await db('insert into interviews (uid, lead_id, data) values ($1, $2, $3) on conflict (uid) do update set data = interviews.data || excluded.data, updated_at = now()', [uid, old ? old.lead_id : lead, JSON.stringify(change)]);
  return send(200, { ok: true });
}
// Borrar una entrevista (solo dueño o llave): las revisadas no se borran.
async function remove(db, uid) {
  let old; try { [old] = await db('select uid, lead_id, data from interviews where uid = $1', [uid]); } catch (e) { if (e.code !== '42P01') throw e; }
  if (!old) return { code: 404, body: { error: 'La entrevista no existe' } };
  if (old.data.reviewed) return { code: 409, body: { error: 'La entrevista está revisada: no se borra' } };
  await db('delete from interviews where uid = $1', [uid]);
  return { code: 200, body: { ok: true, lead: old.lead_id } };
}
// ¿El lead tiene entrevistas? Sirve para no borrar su historial.
const has = async (db, id) => { try { return (await db('select 1 from interviews where lead_id = $1 limit 1', [id])).length > 0; } catch (e) { if (e.code === '42P01') return false; throw e; } };
module.exports = { handle, has, remove };
