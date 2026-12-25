// Piezas comunes de las rutas de la llave de agente sobre registros (oportunidades, aceleradoras): lectura, notas acumulativas, historial y escritura sin pisar cambios ajenos.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nrm = s => String(s || '').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const today = () => new Date().toISOString().slice(0, 10);
const list = async (db, kind) => (await db(`select uid, data from records where kind = '${kind}' order by created_at`)).map(r => ({ uid: r.uid, ...r.data }));
// Valida los campos presentes: texto con tope de largo, fechas AAAA-MM-DD (o vacío para borrar). Devuelve el error o null.
function check(body, allowed, lim, dates = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Se espera un objeto JSON';
  const extra = Object.keys(body).filter(k => !allowed.includes(k));
  if (extra.length) return `Campos no permitidos: ${extra.join(', ')}. Permitidos: ${allowed.join(', ')}`;
  for (const [k, v] of Object.entries(body)) {
    if (k === 'followup' || k === 'contact') continue;
    if (typeof v !== 'string' || v.length > (lim[k] || 500)) return `${k} debe ser texto de máx. ${lim[k] || 500} caracteres`;
    if (dates.includes(k) && v && !DATE.test(v)) return `${k} debe ser AAAA-MM-DD`;
  }
  return null;
}
// Nota acumulativa: se agrega al final con autor y fecha; lo ya escrito no se pisa ni se repite.
const addNote = (old, add, who) => { const cur = String(old || '').trim(), t = String(add || '').trim(); return !t || cur.includes(t) ? null : (cur ? cur + '\n\n' : '') + `[${who} ${today()}] ` + t; };
// Entrada del historial de la tarjeta ({type, text}); no repite la última idéntica.
function addLog(oldLog, f, types, who) {
  if (!f || typeof f !== 'object' || Array.isArray(f) || Object.keys(f).some(k => !['type', 'text'].includes(k)) || !types.includes(f.type) || typeof f.text !== 'string' || !f.text.trim() || f.text.length > 2000) return { error: 'followup debe ser {"type": ' + types.map(t => `"${t}"`).join(' | ') + ', "text": "…"} (texto de máx. 2000)' };
  const log = Array.isArray(oldLog) ? oldLog : [], last = log.at(-1);
  if (last && last.type === f.type && last.text === f.text.trim()) return { log };
  return { log: [...log, { at: new Date().toISOString(), type: f.type, text: f.text.trim(), by: who }], added: true };
}
const diff = (old, set) => Object.keys(set).filter(k => JSON.stringify(set[k]) !== JSON.stringify(old[k]));
// Escribe solo si la tarjeta sigue como la leímos (dos agentes a la vez no se pisan). true = escrito.
async function save(db, uid, kind, before, set) {
  const { uid: _u, ...data } = before;
  return (await db(`update records set data = data || $3::jsonb, updated_at = now() where uid = $1 and kind = '${kind}' and data = $2::jsonb returning uid`, [uid, JSON.stringify(data), JSON.stringify(set)])).length > 0;
}
module.exports = { DATE, nrm, today, list, check, addNote, addLog, diff, save };
