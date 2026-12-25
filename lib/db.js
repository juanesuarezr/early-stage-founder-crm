// Base de datos: Postgres de Neon si hay DATABASE_URL (despliegue en Vercel); si no, Postgres embebido (PGlite)
// guardado en ./data (o DATA_DIR): no hay que instalar ni configurar nada para usarlo en local.
// Modo multiusuario (MULTIUSER=1): cada cuenta tiene su propio esquema `acct_<id>`; las consultas se redirigen a él.
const path = require('path'), { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage();
let conn;
const connect = () => conn ||= process.env.DATABASE_URL
  ? Promise.resolve(require('@neondatabase/serverless').neon(process.env.DATABASE_URL)).then(sql => (t, p) => sql.query(t, p))
  : (async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const pg = new PGlite(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    await pg.waitReady;
    return async (t, p) => (await pg.query(t, p)).rows;
  })().catch(e => { conn = null; throw e; });
// Solo estas tablas son de cada cuenta; `accounts` es común. Se califican las que siguen a from/into/update/join/exists.
const TABLE = /\b(from|into|update|join|exists)(\s+)(leads|log|interviews|records|validation|settings)\b/gi;
const scoped = (text, schema) => text.replace(TABLE, (_, k, sp, t) => `${k}${sp}"${schema}".${t}`);
const query = async (text, params) => {
  const s = als.getStore();
  return (await connect())(s?.schema ? scoped(text, s.schema) : text, params);
};
query.als = als; query.scoped = scoped;
module.exports = query;
