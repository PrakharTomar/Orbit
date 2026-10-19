// Checks that the app's database requests match the live database, before an update ships.
// It reads src/state/liveStore.tsx, finds every `.from('table').select('...')` and every
// `.rpc('name', { args })`, and sends each one to Supabase as a harmless request:
//   - reads ask for zero rows (limit=0), signed out, so no data is ever returned;
//   - functions are called signed out with empty arguments; Supabase refuses to run them
//     ("permission denied") but only after confirming the function and its argument names exist.
// It fails only on mismatches: a table, column, link or function that the database doesn't have.
// Usage: node scripts/api-check.mjs
import { readFileSync } from 'node:fs';

const config = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8');
const URL_ = /SUPABASE_URL = '([^']+)'/.exec(config)[1];
const KEY = /SUPABASE_ANON_KEY = '([^']+)'/.exec(config)[1];
const source = readFileSync(new URL('../src/state/liveStore.tsx', import.meta.url), 'utf8');

// Errors that mean "the app asks for something the database doesn't have".
const MISMATCH = new Set([
  'PGRST200', // link (relationship) not found
  'PGRST201', // link is ambiguous
  'PGRST202', // function not found with these argument names
  'PGRST204', // column not found
  'PGRST205', // table not found
  '42703', // column does not exist
  '42P01', // table does not exist
  '42883', // function does not exist
]);

const reads = [];
for (const m of source.matchAll(/\.from\('(\w+)'\)\s*\.select\(\s*'([^']+)'/g)) reads.push({ table: m[1], select: m[2].replace(/\s+/g, '') });
const rpcs = new Map();
for (const m of source.matchAll(/\.rpc\('(\w+)'(?:,\s*\{([^}]*)\})?/g)) {
  const keys = (m[2] ?? '')
    .split(',')
    .map((part) => part.split(':')[0].trim())
    .filter(Boolean);
  rpcs.set(`${m[1]}(${keys.join(',')})`, { name: m[1], keys });
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const problems = [];

async function check(label, url, init) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { ...init, headers });
    } catch (e) {
      if (attempt < 3) continue;
      problems.push(`${label}: could not reach Supabase (${e.message})`);
      return;
    }
    if (res.ok) return;
    const body = await res.json().catch(() => ({}));
    if (MISMATCH.has(body.code)) problems.push(`${label}: ${body.message}${body.hint ? ` (hint: ${body.hint})` : ''}`);
    else if (res.status >= 500 && attempt < 3) continue;
    else if (res.status >= 500) problems.push(`${label}: server error ${res.status} ${body.message ?? ''}`);
    return;
  }
}

await Promise.all([
  ...reads.map(({ table, select }) => check(`read ${table}`, `${URL_}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=0`, { method: 'GET' })),
  ...[...rpcs.values()].map(({ name, keys }) =>
    check(`function ${name}(${keys.join(', ')})`, `${URL_}/rest/v1/rpc/${name}`, {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(keys.map((k) => [k, null]))),
    })
  ),
]);

console.log(`Checked ${reads.length} reads and ${rpcs.size} functions against the live database.`);
if (problems.length) {
  console.log(`\n${problems.length} mismatch(es) between the app and the database:\n- ${problems.join('\n- ')}`);
  console.log('\nApply the missing migration (or fix the request) before this update ships.');
  process.exit(1);
}
console.log('All match.');
