// Runs every database test against all migrations, in an in-process Postgres (PGlite).
// Supabase-only pieces are swapped for small stand-ins: pg_net records the requests it would
// send, and pg_cron records the jobs it would schedule. Usage: node supabase/tests/run.mjs
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrations = join(here, '..', 'migrations');

const stubs = {
  'create extension if not exists pg_net;': `create schema if not exists net;
create table if not exists net.calls (id serial, url text, body jsonb, headers jsonb);
create or replace function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as
  $$ insert into net.calls (url, body, headers) values (url, body, headers) returning id::bigint $$;`,
  'create extension if not exists pg_cron;': `create schema if not exists cron;
create table if not exists cron.jobs (name text, sched text, cmd text);
create or replace function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ insert into cron.jobs values (n, s, c) returning 1::bigint $$;
do $$ begin create role service_role nologin; exception when duplicate_object then null; end $$;`,
};

let sql = '';
for (const f of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  let text = readFileSync(join(migrations, f), 'utf8');
  for (const [from, to] of Object.entries(stubs)) text = text.replace(from, () => to); // a function, so '$$' isn't read as an escape
  sql += `\n-- ${f}\n${text}\n`;
}
const file = join(mkdtempSync(join(tmpdir(), 'orbit-db-')), 'all.sql');
writeFileSync(file, sql);

let failed = 0;
for (const t of readdirSync(here).filter((f) => f.endsWith('.test.mjs')).sort()) {
  const r = spawnSync(process.execPath, [join(here, t), file], { encoding: 'utf8' });
  const last = (r.stdout || '').trim().split('\n').pop();
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${t.padEnd(22)} ${last ?? ''}`);
  if (r.status !== 0) {
    failed++;
    console.log((r.stdout || '').split('\n').filter((l) => l.includes('FAIL')).join('\n'));
    console.log((r.stderr || '').split('\n').filter((l) => /^\s*(error|\w*Error)\b|^error:/i.test(l)).slice(0, 5).join('\n'));
  }
}
process.exit(failed ? 1 : 0);
