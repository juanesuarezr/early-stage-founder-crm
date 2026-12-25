// Validación de mercado: tabla aparte de leads; no alimenta ningún contador del CRM.
const TYPES = ['Investigación secundaria', 'Entrevista de descubrimiento', 'Prueba de concepto', 'Piloto', 'Pago real'];
const NATURE = ['Directa', 'Secundaria'], STANCE = ['apoya', 'contradice', 'indirecta', 'no concluye'], HSTATUS = ['Sin validar', 'En prueba', 'Validada', 'Refutada'];
const norm = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
class Bad extends Error {}
const text = (d, k, required) => { const v = String(d[k] ?? '').trim(); if (v.length > 5000) throw new Bad(`${k}: máximo 5000 caracteres`); if (required && !v) throw new Bad(`Falta: ${k}`); return v; };
const one = (v, list, k) => { if (!list.includes(v)) throw new Bad(`${k} inválido`); return v; };
const ref = (rows, id, kind) => { const r = rows.find(x => x.id === +id && x.kind === kind); if (!r) throw new Bad(`No existe: ${kind}`); return r.id; };

function clean(kind, d, rows, leadIds) {
  if (kind === 'evidence') {
    const date = text(d, 'date', true), strength = Number(d.strength);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) throw new Bad('date debe ser AAAA-MM-DD');
    if (d.strength === '' || !Number.isInteger(strength) || strength < 0 || strength > 10) throw new Bad('strength debe ser un entero de 0 a 10');
    const contacts = [...new Set((d.contacts || []).map(Number))];
    if (contacts.some(c => !leadIds.has(c))) throw new Bad('Contacto inexistente');
    const data = { title: text(d, 'title', true), date, type: one(d.type, TYPES, 'type'), strength, contacts };
    for (const k of ['authors', 'segment', 'reference', 'biases', 'limitations']) data[k] = text(d, k);
    data.summary = text(d, 'summary', true);
    return { data, key: norm(data.title) + '|' + date };
  }
  if (kind === 'signal') {
    const data = { evidence: ref(rows, d.evidence, 'evidence'), author: text(d, 'author', true), observation: text(d, 'observation', true), reference: text(d, 'reference'), nature: one(d.nature, NATURE, 'nature') };
    return { data, key: [data.evidence, norm(data.author), norm(data.observation)].join('|') };
  }
  if (kind === 'hypothesis') {
    const data = { title: text(d, 'title', true), status: one(d.status || HSTATUS[0], HSTATUS, 'status'), criterion: text(d, 'criterion'), missing: text(d, 'missing'), next: d.next === true };
    return { data, key: norm(data.title) };
  }
  if (kind === 'link') {
    const data = { hypothesis: ref(rows, d.hypothesis, 'hypothesis'), signal: ref(rows, d.signal, 'signal'), stance: one(d.stance, STANCE, 'stance'), why: text(d, 'why', true) };
    return { data, key: data.hypothesis + '|' + data.signal };
  }
  throw new Bad('kind inválido');
}

// Reglas que deben cumplirse después de cualquier cambio.
function check(rows) {
  const of = k => rows.filter(r => r.kind === k), byId = new Map(rows.map(r => [r.id, r.data]));
  for (const s of of('signal')) if (s.data.nature === 'Directa' && byId.get(s.data.evidence).type === TYPES[0]) throw new Bad('Una investigación secundaria no puede tener señales directas');
  for (const h of of('hypothesis')) if (h.data.status === 'Validada') {
    if (!h.data.criterion) throw new Bad('Para marcar Validada falta el criterio de éxito');
    if (!of('link').some(l => l.data.hypothesis === h.id && l.data.stance === 'apoya' && byId.get(l.data.signal).nature === 'Directa'))
      throw new Bad('Para marcar Validada se necesita una evidencia directa vinculada que la apoye');
  }
}

let ready;
async function handle(db, method, body, send) {
  ready ||= db(require('./schema').validation).catch(e => { ready = null; throw e; });
  await ready;
  const rows = await db('select id, kind, key, data from validation order by id');
  if (method === 'GET') return send(200, { rows: rows.map(({ id, kind, data }) => ({ id, kind, ...data })) });
  try {
    const { kind, id, remove, data: input = {} } = body || {};
    const old = id ? rows.find(r => r.id === +id && r.kind === kind) : null;
    if (id && !old) return send(404, { error: 'No existe' });
    if (remove) {
      if (kind !== 'link' || !old) return send(403, { error: 'Solo se pueden quitar vínculos' });
      check(rows.filter(r => r !== old));
      await db('delete from validation where id = $1', [old.id]);
      return send(200, { ok: true });
    }
    const leadIds = new Set(kind === 'evidence' ? (await db('select id from leads')).map(r => r.id) : []);
    const { data, key } = clean(kind, { ...old?.data, ...input }, rows, leadIds);
    if (rows.some(r => r.kind === kind && r.key === key && r !== old)) return send(409, { error: 'Ya existe un registro igual' });
    const next = { id: old?.id ?? -1, kind, key, data };
    check(old ? rows.map(r => r === old ? next : r) : [...rows, next]);
    const [saved] = old
      ? await db('update validation set key = $2, data = $3, updated_at = now() where id = $1 returning id', [old.id, key, JSON.stringify(data)])
      : await db('insert into validation (kind, key, data) values ($1, $2, $3) on conflict (kind, key) do nothing returning id', [kind, key, JSON.stringify(data)]);
    if (!saved) return send(409, { error: 'Ya existe un registro igual' });
    if (kind === 'hypothesis' && data.next) await db("update validation set data = data || '{\"next\":false}'::jsonb where kind = 'hypothesis' and id <> $1", [saved.id]);
    return send(200, { id: saved.id });
  } catch (e) {
    if (e instanceof Bad) return send(400, { error: e.message });
    throw e;
  }
}
module.exports = { handle, TYPES, NATURE, STANCE, HSTATUS };
