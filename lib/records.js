// Records for the Founder OS modules (calendar, surveys, pipeline, co-founders, vendors, accelerators, networking, events, settings).
// A single additive table; it does not touch leads or interviews. Only the owner writes; sensitive data (co-founders, settings) is only read by the owner.
const KINDS = ['event', 'survey', 'resp', 'deal', 'cofounder', 'provider', 'accel', 'answer', 'net', 'evt', 'config', 'secret'];
const ical = require('./ical');
const PRIVATE = ['cofounder', 'config'];
const MAX = 60000, MAX_RESP = 2000;
let ready;
const table = db => ready ||= db(require('./schema').records).catch(e => { ready = null; throw e; });

async function handle(db, who, method, body, send) {
  await table(db);
  const owner = who === 'pantalla';
  // Secrets (iCal links) never reach the browser: only a projection without the URL.
  if (method === 'GET') return send(200, { rows: (await db('select uid, kind, data from records order by created_at')).filter(r => owner || !PRIVATE.includes(r.kind)).filter(r => r.kind !== 'secret' || owner).map(r => ({ uid: r.uid, kind: r.kind, data: r.kind === 'secret' ? { name: r.data.name, color: r.data.color, saved: !!r.data.url } : r.data })) });
  if (!owner) return send(403, { error: 'no permission' });
  const { uid, kind, data, remove } = body || {}, bad = error => send(400, { error });
  if (!/^[a-z0-9-]{4,40}$/.test(uid || '') || !(KINDS.includes(kind) || /^x-[a-z0-9]{3,10}$/.test(kind))) return bad('Invalid data');   // x-…: custom sections (see Settings)
  if (kind === 'config' && uid !== 'main') return bad('Invalid data');
  if (kind === 'secret' && !/^ical-[a-z0-9-]{4,30}$/.test(uid)) return bad('Invalid data');
  const [old] = await db('select uid, kind, data from records where uid = $1', [uid]);
  if (old && old.kind !== kind) return bad('Invalid data');
  if (remove) {
    if (!old) return send(200, { ok: true });
    if (kind === 'survey' && (await db('select count(*)::int as n from records where kind = $1 and data->>\'survey\' = $2', ['resp', uid]))[0]?.n) return send(409, { error: 'The survey has responses: archive it instead of deleting it' });
    await db('delete from records where uid = $1', [uid]);
    return send(200, { ok: true });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length > 80 || JSON.stringify(data).length > MAX) return bad('Invalid data');
  if (data.contact !== undefined && data.contact !== '' && data.contact !== null) {
    const [l] = Number.isInteger(data.contact) ? await db('select data from leads where id = $1', [data.contact]) : [];
    if (!l) return bad('The linked contact does not exist');
  }
  if (kind === 'secret') {
    const d = data; if (typeof d.name !== 'string' || !d.name.trim() || d.name.length > 60) return bad('Give the calendar a name');
    if (d.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(d.color)) return bad('Invalid color');
    if (d.url !== undefined) { d.url = ical.normUrl(d.url); if (!ical.URL_OK.test(d.url)) return bad('That link is not from a supported calendar: use the iCal (.ics) link from Google Calendar, Outlook or iCloud'); }
    else if (!old) return bad('The link is missing');
    for (const k of Object.keys(d)) if (!['name', 'color', 'url'].includes(k)) delete d[k];
  }
  await db('insert into records (uid, kind, data) values ($1, $2, $3) on conflict (uid) do update set data = records.data || excluded.data, updated_at = now()', [uid, kind, JSON.stringify(data)]);
  return send(200, { ok: true });
}


// Meeting linked to a contact (created by the agent or the owner). One per contact+date+time or title; it never duplicates or overwrites written notes.
async function upsertMeeting(db, body, send) {
  await table(db); const b = body && typeof body === 'object' ? body : {}, bad = e => send(400, { error: e }), str = (k, n) => typeof b[k] === 'string' && b[k].length <= n;
  if (!Number.isInteger(b.lead)) return bad('lead (numeric contact id) is required');
  if (!str('title', 160) || !b.title.trim()) return bad('title is required (max 160)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) return bad('date must be YYYY-MM-DD');
  for (const k of ['start', 'end']) if (b[k] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b[k])) return bad(k + ' must be HH:MM');
  if (b.place !== undefined && !str('place', 200)) return bad('place is invalid'); if (b.notes !== undefined && !str('notes', 5000)) return bad('notes is invalid');
  const [l] = await db('select id from leads where id = $1', [b.lead]); if (!l) return send(404, { error: 'The contact does not exist: create it first with POST /api/leads' });
  const nrm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const old = (await db('select uid, data from records where kind = $1', ['event'])).find(r => r.data.contact === b.lead && r.data.date === b.date && ((r.data.start || '') === (b.start || '') || nrm(r.data.name) === nrm(b.title)));
  const set = { name: b.title.trim(), date: b.date, contact: b.lead };
  for (const k of ['start', 'end', 'place']) if (b[k] !== undefined) set[k] = b[k];
  if (b.notes && !(old?.data.notes || '').trim()) set.notes = b.notes;
  const uid = old ? old.uid : 'mtg-' + require('crypto').randomBytes(6).toString('hex');
  const data = old ? set : { tipo: 'Entrevista de discovery', estado: 'Confirmado', source: 'agent', ...set };
  await db('insert into records (uid, kind, data) values ($1, $2, $3) on conflict (uid) do update set data = records.data || excluded.data, updated_at = now()', [uid, 'event', JSON.stringify(data)]);
  return send(old ? 200 : 201, { uid, created: !old, lead: b.lead });
}

// ---- Public survey: only title, description, questions and consent; never contact data. ----
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const open = d => d.estado === 'Activa' && (!d.start || d.start <= new Date().toISOString().slice(0, 10)) && (!d.end || d.end >= new Date().toISOString().slice(0, 10));
async function survey(db, uid) { await table(db); const [r] = /^[a-z0-9-]{4,40}$/.test(uid || '') ? await db('select uid, kind, data from records where uid = $1', [uid]) : []; return r && r.kind === 'survey' ? r : null; }

function page(r) {
  const d = r.data, qs = Array.isArray(d.questions) ? d.questions : [];
  const input = q => { const n = `q_${esc(q.id)}`, req = q.req ? 'required' : '';
    if (q.type === 'parrafo') return `<textarea name="${n}" rows="4" maxlength="3000" ${req}></textarea>`;
    if (q.type === 'unica' || q.type === 'sino') return (q.type === 'sino' ? ['Sí', 'No'] : q.opts || []).map(o => `<label class="o"><input type="radio" name="${n}" value="${esc(o)}" ${req}> ${esc(o)}</label>`).join('');
    if (q.type === 'multiple') return (q.opts || []).map(o => `<label class="o"><input type="checkbox" name="${n}" value="${esc(o)}"> ${esc(o)}</label>`).join('');
    if (q.type === 'escala') return `<div class="sc">${[1, 2, 3, 4, 5].map(i => `<label class="o"><input type="radio" name="${n}" value="${i}" ${req}> ${i}</label>`).join('')}</div>`;
    return `<input name="${n}" maxlength="500" ${req}>`; };
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(d.name)}</title>
<style>body{margin:0;background:#f3f6f1;color:#102820;font:16px/1.5 system-ui,sans-serif}main{max-width:620px;margin:0 auto;padding:32px 20px 60px}h1{font-size:28px;letter-spacing:-.02em;margin:0 0 6px}fieldset{border:0;padding:0;margin:22px 0}legend{font-weight:600;margin-bottom:8px}input:not([type=radio]):not([type=checkbox]),textarea{width:100%;padding:10px 12px;border:1px solid #cdd8d0;border-radius:12px;font:inherit}.o{display:block;margin:6px 0}.sc{display:flex;gap:14px}.sc .o{margin:0}button{background:#D5FA75;border:0;border-radius:999px;padding:12px 26px;font:600 16px system-ui;cursor:pointer}.c{background:#fff;border-radius:14px;padding:14px;margin:22px 0;font-size:14px}#m{margin-top:14px;font-weight:600}</style></head><body><main>
<h1>${esc(d.name)}</h1><p>${esc(d.desc)}</p><form id="f">${qs.map(q => `<fieldset><legend>${esc(q.t)}${q.req ? ' *' : ''}</legend>${input(q)}</fieldset>`).join('')}
<div class="c"><label><input type="checkbox" name="consent" required> ${esc(d.consent)}</label></div><button>Enviar respuestas</button><div id="m" role="status"></div></form></main>
<script>const Q=${JSON.stringify(qs.map(q => ({ id: q.id, type: q.type })))};f.onsubmit=async e=>{e.preventDefault();const a={},F=new FormData(f);for(const q of Q){const v=F.getAll('q_'+q.id);if(v.length)a[q.id]=q.type==='multiple'?v:v[0]}
m.textContent='Enviando…';const r=await fetch('/api/survey-response',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid:${JSON.stringify(r.uid)},consent:true,answers:a})}).catch(()=>null);
if(r&&r.ok){f.hidden=true;document.querySelector('main').insertAdjacentHTML('beforeend','<p><b>Gracias. Tus respuestas se guardaron.</b></p>')}else m.textContent=(r&&(await r.json().catch(()=>({}))).error)||'No se pudo enviar. Inténtalo de nuevo.'}</script></body></html>`;
}

async function publicGet(db, uid, send) {
  const r = await survey(db, uid);
  if (!r || !open(r.data) || !r.data.consent) return send(404, '<!doctype html><meta charset="utf-8"><title>Encuesta</title><p style="font:16px system-ui;padding:32px">This survey is not available.</p>', 'text/html; charset=utf-8');
  return send(200, page(r), 'text/html; charset=utf-8');
}

// Validates against the survey's questions; only saves responses with consent.
async function publicPost(db, body, newUid, send) {
  const { uid, consent, answers } = body || {}, bad = error => send(400, { error });
  const r = await survey(db, uid);
  if (!r || !open(r.data)) return send(404, { error: 'The survey is not available' });
  if (consent !== true) return bad('We need your consent to save the answers');
  if (!answers || typeof answers !== 'object' || Array.isArray(answers) || JSON.stringify(answers).length > 20000) return bad('Invalid responses');
  const clean = {};
  for (const q of r.data.questions || []) {
    const v = answers[q.id], empty = v === undefined || v === '' || (Array.isArray(v) && !v.length);
    if (empty) { if (q.req) return bad(`Missing answer: ${q.t}`); continue; }
    const opts = q.type === 'sino' ? ['Sí', 'No'] : q.type === 'escala' ? ['1', '2', '3', '4', '5'] : q.opts || [];
    if (q.type === 'multiple') { if (!Array.isArray(v) || v.some(x => !opts.includes(x))) return bad('Invalid response'); clean[q.id] = v; }
    else if (q.type === 'unica' || q.type === 'sino' || q.type === 'escala') { if (!opts.includes(String(v))) return bad('Invalid response'); clean[q.id] = String(v); }
    else { if (typeof v !== 'string' || v.length > 3000) return bad('Invalid response'); clean[q.id] = v; }
  }
  if ((await db('select count(*)::int as n from records where kind = $1 and data->>\'survey\' = $2', ['resp', uid]))[0]?.n >= MAX_RESP) return send(429, { error: 'This survey has already received the maximum number of responses' });
  await db('insert into records (uid, kind, data) values ($1, $2, $3) on conflict (uid) do nothing', [newUid, 'resp', JSON.stringify({ survey: uid, at: new Date().toISOString(), answers: clean, consent: true, source: 'pública' })]);
  return send(200, { ok: true });
}
// Reads the connected calendars from the server; returns events, never the URLs.
async function icalEvents(db, tz, now = new Date()) {
  await table(db); const rows = await db('select uid, kind, data from records where kind = $1 order by created_at', ['secret']);
  const day = n => new Date(now.getTime() + n * 864e5).toISOString().slice(0, 10), from = day(-35), to = day(120);
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'UTC'; }
  return Promise.all(rows.map(async r => { try { return { uid: r.uid, name: r.data.name, color: r.data.color || '#3f4ed8', events: ical.parse(await ical.download(r.data.url), from, to, tz) }; } catch (e) { return { uid: r.uid, name: r.data.name, color: r.data.color || '#3f4ed8', events: [], error: e.name === 'TimeoutError' ? 'Google took too long' : String(e.message || 'Could not read it').slice(0, 120) }; } }));
}
module.exports = { icalEvents, upsertMeeting, handle, publicGet, publicPost, KINDS };
