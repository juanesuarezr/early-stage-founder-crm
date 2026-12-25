// Tablas de la base (una sola definición). Todas son «create table if not exists»: se pueden correr siempre.
module.exports = {
  leads: 'create table if not exists leads (id int primary key, data jsonb not null, updated_at timestamptz not null default now())',
  log: 'create table if not exists log (at timestamptz not null default now(), who text, lead_id int, changes jsonb)',
  interviews: 'create table if not exists interviews (uid text primary key, lead_id int not null, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())',
  records: 'create table if not exists records (uid text primary key, kind text not null, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())',
  settings: 'create table if not exists settings (key text primary key, data jsonb not null)',
  validation: 'create table if not exists validation (id serial primary key, kind text not null, key text not null, data jsonb not null, updated_at timestamptz not null default now(), unique (kind, key))',
};
