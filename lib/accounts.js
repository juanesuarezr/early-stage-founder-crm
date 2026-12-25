// Cuentas del modo multiusuario (MULTIUSER=1): correo + contraseña, cookie firmada y una llave de API por cuenta.
// Cada cuenta guarda sus datos en su propio esquema de Postgres (`acct_<id>`, ver lib/db.js).
const crypto = require('crypto');
const query = require('./db');
const DDL = require('./schema');
const MAX = () => +process.env.MAX_ACCOUNTS || 500;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const eq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const sign = id => `${id}.${crypto.createHmac('sha256', process.env.SESSION_SECRET).update('m' + id).digest('hex')}`;
const newKey = id => `fcrm_${id}_${crypto.randomBytes(24).toString('hex')}`;

let ready; const ensured = new Set();
const init = () => ready ||= query('create table if not exists accounts (id serial primary key, email text unique not null, pw text not null, key_hash text not null default \'\', created_at timestamptz not null default now())').catch(e => { ready = null; throw e; });
// Crea las tablas de la cuenta la primera vez que este proceso la ve.
async function ensure(id) {
  const schema = `acct_${id}`;
  if (ensured.has(schema)) return schema;
  await query(`create schema if not exists "${schema}"`);
  await query.als.run({ schema }, async () => { for (const ddl of Object.values(DDL)) await query(ddl); });
  ensured.add(schema); return schema;
}

async function signup(email, password) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) return { error: 'Escribe un correo válido.' };
  if (String(password || '').length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' };
  await init();
  if ((await query('select count(*)::int n from accounts'))[0].n >= MAX()) return { error: 'Esta instancia llegó a su límite de cuentas. Despliega la tuya (ver README).' };
  const salt = crypto.randomBytes(16).toString('hex');
  const r = await query('insert into accounts (email, pw) values ($1, $2) on conflict (email) do nothing returning id', [email, `${salt}:${scrypt(password, salt)}`]);
  if (!r.length) return { error: 'Ese correo ya tiene cuenta.' };
  const id = r[0].id, key = newKey(id);
  await query('update accounts set key_hash = $1 where id = $2', [sha(key), id]);
  await ensure(id);
  return { id, key, cookie: sign(id) };
}
async function login(email, password) {
  await init();
  const r = await query('select id, pw, key_hash from accounts where email = $1', [String(email || '').trim().toLowerCase()]);
  const [salt, h] = (r[0]?.pw || ':').split(':');
  const ok = r.length && eq(scrypt(String(password || ''), salt), h || '');
  return ok ? { id: r[0].id, cookie: sign(r[0].id), kh: r[0].key_hash.slice(0, 12) } : null;
}
// Quién llama: { id, via: 'cookie' | 'key' } o null.
async function resolve(req) {
  const c = /(?:^|;\s*)m=(\d+)\.([0-9a-f]{64})/.exec(req.headers.cookie || '');
  if (c && eq(sign(c[1]), `${c[1]}.${c[2]}`)) { await init(); const r = await query('select id from accounts where id = $1', [+c[1]]); if (r.length) return { id: +c[1], via: 'cookie' }; }
  const k = /^fcrm_(\d+)_[0-9a-f]{48}$/.exec((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (k) { await init(); const r = await query('select key_hash from accounts where id = $1', [+k[1]]); if (r.length && eq(r[0].key_hash, sha(req.headers.authorization.replace(/^Bearer /, '')))) return { id: +k[1], via: 'key' }; }
  return null;
}
// Corre fn dentro de la cuenta de un token MCP; undefined si la cuenta ya no existe o se generó una llave nueva (revoca los tokens).
async function scope(id, kh, fn) {
  if (!Number.isInteger(id) || typeof kh !== 'string') return undefined;
  await init(); const r = await query('select key_hash from accounts where id = $1', [id]);
  if (!r.length || r[0].key_hash.slice(0, 12) !== kh) return undefined;
  const schema = await ensure(id); return query.als.run({ schema, via: 'key' }, fn);
}
async function rotateKey(id) { const key = newKey(id); await query('update accounts set key_hash = $1 where id = $2', [sha(key), id]); return key; }
module.exports = { signup, login, resolve, ensure, rotateKey, scope, sign };
