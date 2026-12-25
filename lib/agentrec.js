// Shared pieces of the agent-key routes over records (opportunities, accelerators): reading, cumulative notes, history and writing without overwriting others' changes.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nrm = s => String(s || '').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const today = () => new Date().toISOString().slice(0, 10);
const list = async (db, kind) => (await db(`select uid, data from records where kind = '${kind}' order by created_at`)).map(r => ({ uid: r.uid, ...r.data }));
// Validates the present fields: text with a length cap, YYYY-MM-DD dates (or empty to clear). Returns the error or null.
function check(body, allowed, lim, dates = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'A JSON object is expected';
  const extra = Object.keys(body).filter(k => !allowed.includes(k));
  if (extra.length) return `Fields not allowed: ${extra.join(', ')}. Allowed: ${allowed.join(', ')}`;
  for (const [k, v] of Object.entries(body)) {
    if (k === 'followup' || k === 'contact') continue;
    if (typeof v !== 'string' || v.length > (lim[k] || 500)) return `${k} must be text of max ${lim[k] || 500} characters`;
    if (dates.includes(k) && v && !DATE.test(v)) return `${k} must be YYYY-MM-DD`;
  }
  return null;
}
// Cumulative note: appended at the end with author and date; what is already written is neither overwritten nor repeated.
const addNote = (old, add, who) => { const cur = String(old || '').trim(), t = String(add || '').trim(); return !t || cur.includes(t) ? null : (cur ? cur + '\n\n' : '') + `[${who} ${today()}] ` + t; };
// Card history entry ({type, text}); it does not repeat an identical latest one.
function addLog(oldLog, f, types, who) {
  if (!f || typeof f !== 'object' || Array.isArray(f) || Object.keys(f).some(k => !['type', 'text'].includes(k)) || !types.includes(f.type) || typeof f.text !== 'string' || !f.text.trim() || f.text.length > 2000) return { error: 'followup debe ser {"type": ' + types.map(t => `"${t}"`).join(' | ') + ', "text": "…"} (text of max 2000)' };
  const log = Array.isArray(oldLog) ? oldLog : [], last = log.at(-1);
  if (last && last.type === f.type && last.text === f.text.trim()) return { log };
  return { log: [...log, { at: new Date().toISOString(), type: f.type, text: f.text.trim(), by: who }], added: true };
}
const diff = (old, set) => Object.keys(set).filter(k => JSON.stringify(set[k]) !== JSON.stringify(old[k]));
// Writes only if the card is still as we read it (two agents at once do not overwrite each other). true = written.
async function save(db, uid, kind, before, set) {
  const { uid: _u, ...data } = before;
  return (await db(`update records set data = data || $3::jsonb, updated_at = now() where uid = $1 and kind = '${kind}' and data = $2::jsonb returning uid`, [uid, JSON.stringify(data), JSON.stringify(set)])).length > 0;
}
module.exports = { DATE, nrm, today, list, check, addNote, addLog, diff, save };
