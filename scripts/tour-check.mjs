// Checks the app tour still matches the app: every target a tour step points at (src/tour/steps.ts)
// must be marked on some screen with spot('…'). Run in the Checks workflow, so a screen change that
// removes a target fails loudly instead of the tour silently skipping that step.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const steps = readFileSync('src/tour/steps.ts', 'utf8');
const targets = [...steps.matchAll(/target:\s*'([^']+)'/g)].map((m) => m[1]);

const marked = new Set();
function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) {
      const text = readFileSync(p, 'utf8');
      for (const m of text.matchAll(/spot\('([^']+)'\)/g)) marked.add(m[1]);
      for (const m of text.matchAll(/spot\(`tab\.\$\{key\}`\)/g)) for (const t of ['today', 'chat', 'plans', 'play', 'us']) marked.add(`tab.${t}`);
    }
  }
}
walk('src');
const missing = targets.filter((t) => !marked.has(t));
console.log(`${targets.length} tour steps point at things on screen; ${missing.length ? 'missing: ' + missing.join(', ') : 'all are marked'}.`);
process.exit(missing.length ? 1 : 0);
