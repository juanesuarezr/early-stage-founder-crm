// Discovery interviews: a separate table; never deleted. Flat text fields so only what changes is saved.
const TEMPLATE = 'v2-10q';
const PILOT = /^(pilot|pd|pp|pq)\./; // Pilot Mode fields
let ready;
async function handle(db, who, method, body, send, strict) {   // strict: the Claude/ChatGPT connection (MCP) keeps the strict rules
  ready ||= db(require('./schema').interviews).catch(e => { ready = null; throw e; });
  await ready;
  // shortcut: the list carries the transcripts; split them out if it nears 4.5 MB (Vercel limit).
  if (method === 'GET') return send(200, { rows: (await db('select uid, lead_id, data from interviews order by created_at')).map(r => ({ uid: r.uid, lead: r.lead_id, data: r.data })) });
  const { uid, lead, data } = body || {};
  const bad = error => send(400, { error });
  if (!/^[a-z0-9-]{8,40}$/.test(uid || '') || !data || typeof data !== 'object') return bad('Invalid data');
  for (const [k, v] of Object.entries(data))
    if (!/^[a-z0-9_.]{1,30}$/.test(k) || typeof v !== 'string' || v.length > (k === 'transcript' ? 300000 : 5000) || ['template', 'by', 'transcript_original', 'lead_name', 'company'].includes(k)) return bad(`Invalid or too long field: ${k}`);
  for (const [k, v] of Object.entries(data)) if (/\.(sc|ps)$/.test(k) && !/^[0-3]?$/.test(v)) return bad(`Invalid score in ${k}: use 0 to 3`);
  const [old] = await db('select uid, lead_id, data from interviews where uid = $1', [uid]);
  const change = { ...data, by: who };
  if (who !== 'pantalla') { // the agent can edit and overwrite (reviewed ones too, which go back to pending), but never confirms scores (.sc); through MCP it neither overwrites nor touches reviewed ones
    if (Object.keys(data).some(k => /\.sc$/.test(k))) return send(403, { error: 'Only the main account confirms scores (.sc); the agent proposes with .ps' });
    if (strict && who === 'agente' && old?.data.reviewed) return send(403, { error: 'The interview is already reviewed: the agent does not modify it' });
    const clash = !strict || who !== 'agente' ? [] : Object.keys(data).filter(k => !k.startsWith('ag.') && String(old?.data[k] || '').trim() && old.data[k] !== data[k]);
    if (clash.length) return send(409, { error: 'The agent does not overwrite what is already written', conflict: clash });
  }
  if (who !== 'pantalla') { // only the owner marks it reviewed; if the agent edits, it goes back to pending
    if (data.reviewed) return send(403, { error: 'Only a person on the main account can mark it Reviewed' });
    change.reviewed = '';
  }
  const next = { ...old?.data, ...change };
  // Pilot Mode: a reviewed interview is not touched from here, and "agreed" requires everything and is only set by the owner.
  if (old?.data.reviewed && Object.keys(data).some(k => PILOT.test(k))) return send(409, { error: 'The interview is already reviewed: it cannot be edited from Pilot' });
  if (next['pp.level'] === 'acordado') {
    const t = k => String(next[k] || '').trim();
    if (who !== 'pantalla' || !t('pp.confirmed') || !t('pp.validated') || !t('pd.flow') || !t('pd.owner') || !/^\d{4}-\d{2}-\d{2}$/.test(t('pd.date'))) return bad('An agreed pilot needs the prospect’s confirmation, flow, owner, date and your validation');
  }
  if (next.reviewed) {
    if (!next.date || !(next.summary || '').trim()) return bad('To mark it Reviewed, the date and summary are missing');
    if (next.transcript && !next.transcript_original) change.transcript_original = next.transcript;
  }
  if (!old) {
    const [l] = Number.isInteger(lead) ? await db('select data from leads where id = $1', [lead]) : [];
    if (!l) return bad('The lead does not exist');
    Object.assign(change, { template: TEMPLATE, lead_name: l.data.name || '', company: l.data.company || '' });
  }
  await db('insert into interviews (uid, lead_id, data) values ($1, $2, $3) on conflict (uid) do update set data = interviews.data || excluded.data, updated_at = now()', [uid, old ? old.lead_id : lead, JSON.stringify(change)]);
  return send(200, { ok: true });
}
// Delete an interview (owner or key only): reviewed ones are not deleted.
async function remove(db, uid) {
  let old; try { [old] = await db('select uid, lead_id, data from interviews where uid = $1', [uid]); } catch (e) { if (e.code !== '42P01') throw e; }
  if (!old) return { code: 404, body: { error: 'The interview does not exist' } };
  if (old.data.reviewed) return { code: 409, body: { error: 'The interview is reviewed: it cannot be deleted' } };
  await db('delete from interviews where uid = $1', [uid]);
  return { code: 200, body: { ok: true, lead: old.lead_id } };
}
// Does the lead have interviews? Used so its history is not deleted.
const has = async (db, id) => { try { return (await db('select 1 from interviews where lead_id = $1 limit 1', [id])).length > 0; } catch (e) { if (e.code === '42P01') return false; throw e; } };
module.exports = { handle, has, remove };
