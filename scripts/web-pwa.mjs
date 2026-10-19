// Runs after `expo export --platform web`: turns the exported site into an installable web app.
// Adds the Home Screen icon, app name and colours to index.html, and makes invite links
// (/join?invite=CODE) open the app page. Usage: node scripts/web-pwa.mjs dist
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const file = join(dist, 'index.html');
let html = readFileSync(file, 'utf8');

const head = `
    <meta name="description" content="Keep your friends in orbit. One photo a day, one game a day, and plans that actually happen." />
    <meta name="theme-color" content="#F3F0FF" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="Orbit" />
  `;
if (!html.includes('rel="manifest"')) html = html.replace('</head>', `${head}</head>`);
// viewport-fit=cover lets the app use the full iPhone screen (it already keeps clear of the notch).
html = html.replace(/content="width=device-width, initial-scale=1, shrink-to-fit=no"/, 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
writeFileSync(file, html);

// Invite links open /join: serve the same app page there.
mkdirSync(join(dist, 'join'), { recursive: true });
writeFileSync(join(dist, 'join', 'index.html'), html);
writeFileSync(join(dist, 'join.html'), html);

for (const f of ['manifest.webmanifest', 'apple-touch-icon.png', '.well-known/assetlinks.json']) {
  if (!existsSync(join(dist, f))) throw new Error(`${f} is missing from ${dist}: is the public/ folder being copied?`);
}
console.log('Web app ready in', dist);
