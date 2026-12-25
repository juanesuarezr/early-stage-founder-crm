// Database: Neon Postgres if DATABASE_URL is set (Vercel deployment); otherwise embedded Postgres (PGlite)
// stored in ./data (or DATA_DIR): nothing to install or configure to use it locally.
// Multi-user mode (MULTIUSER=1): each account has its own `acct_<id>` schema; queries are redirected to it.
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
// Only these tables belong to each account; `accounts` is shared. Those following from/into/update/join/exists are qualified.
const TABLE = /\b(from|into|update|join|exists)(\s+)(leads|log|interviews|records|validation|settings)\b/gi;
const scoped = (text, schema) => text.replace(TABLE, (_, k, sp, t) => `${k}${sp}"${schema}".${t}`);
const query = async (text, params) => {
  const s = als.getStore();
  return (await connect())(s?.schema ? scoped(text, s.schema) : text, params);
};
query.als = als; query.scoped = scoped;
module.exports = query;
