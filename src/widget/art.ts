// The home-screen widget's artwork, drawn as SVG (Android turns each into a crisp picture). Kept free of
// React Native so the same drawings can be previewed on a computer (scripts/widget-preview.mjs).
//
//   card   the background: a deep-space gradient with soft violet/pink light (dark) or a pearl one (light)
//   orbit  the group as a tiny solar system: one planet per friend, lit once they've posted today.
//          The planets move along the orbit through the day, so every redraw looks a little different.
//   flame  the streak flame (grey when there's no streak)
//   week   the last days as a row of bars: filled for streak days, outlined for today

export type Theme = 'light' | 'dark';
type Pal = {
  bgA: string; bgB: string; glowA: string; glowB: string; ink: string; soft: string; ring: string;
  dim: string; empty: string; segA: string; segB: string; today: string; star: string;
};
export const PAL: Record<Theme, Pal> = {
  dark: {
    bgA: '#271D63', bgB: '#0E0A27', glowA: '#7C60FF', glowB: '#FF5FA2', ink: '#FFFFFF', soft: '#ABA4D8',
    ring: '#FFFFFF', dim: '#3B3373', empty: '#FFFFFF', segA: '#FFD23F', segB: '#FF8A3D', today: '#FFFFFF', star: '#FFFFFF',
  },
  light: {
    bgA: '#FFFFFF', bgB: '#ECE6FF', glowA: '#8C74FF', glowB: '#FF86B9', ink: '#1A1446', soft: '#6A62A0',
    ring: '#1A1446', dim: '#D8D1F3', empty: '#1A1446', segA: '#6B4EFF', segB: '#FF5FA2', today: '#1A1446', star: '#6B4EFF',
  },
};
const PLANETS = ['#FF5FA2', '#3DDC97', '#4CC9F0', '#FF8A3D', '#B39CFF', '#FFD23F', '#FF7A7A', '#7CE0C3'];
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The card behind everything (w × h in dp; drawn at 3× for sharpness). */
export function cardSvg(w: number, h: number, t: Theme) {
  const p = PAL[t];
  const stars =
    t === 'dark'
      ? Array.from({ length: 9 }, (_, i) => {
          const x = (((i * 73) % 97) / 97) * 0.3, y = ((i * 37) % 89) / 89, s = 0.5 + ((i * 13) % 7) / 10; // only around the orbit, never behind text
          return `<circle cx="${r1(x * w)}" cy="${r1(y * h)}" r="${s}" fill="${p.star}" fill-opacity="${0.18 + ((i * 7) % 5) / 20}"/>`;
        }).join('')
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bgA}"/><stop offset="1" stop-color="${p.bgB}"/></linearGradient>
    <radialGradient id="ga" cx="${r1(h * 0.55)}" cy="${r1(h * 0.5)}" r="${r1(h * 1.1)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${p.glowA}" stop-opacity="${t === 'dark' ? 0.55 : 0.22}"/><stop offset="1" stop-color="${p.glowA}" stop-opacity="0"/></radialGradient>
    <radialGradient id="gb" cx="${r1(w * 0.95)}" cy="${r1(h * 1.05)}" r="${r1(h * 1.2)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${p.glowB}" stop-opacity="${t === 'dark' ? 0.32 : 0.18}"/><stop offset="1" stop-color="${p.glowB}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" rx="24" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" rx="24" fill="url(#ga)"/>
  <rect width="${w}" height="${h}" rx="24" fill="url(#gb)"/>
  ${stars}
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="23.5" fill="none" stroke="${p.ink}" stroke-opacity="${t === 'dark' ? 0.1 : 0.07}"/>
</svg>`;
}

/**
 * The group's little solar system. `members` planets (at most 8), the first `posted` of them lit.
 * `minutes` (minutes since midnight) turns the orbit, so the planets travel round it during the day.
 */
export function orbitSvg(size: number, t: Theme, members: number, posted: number, minutes: number) {
  const p = PAL[t];
  const n = Math.max(1, Math.min(8, members));
  const lit = Math.max(0, Math.min(n, posted));
  const base = (minutes / 1440) * Math.PI * 2 * 4; // four laps a day
  const tilt = (-20 * Math.PI) / 180;
  const planets = Array.from({ length: n }, (_, i) => {
    const a = base + (i / n) * Math.PI * 2;
    const ex = Math.cos(a) * 44, ey = Math.sin(a) * 15;
    const x = 50 + ex * Math.cos(tilt) - ey * Math.sin(tilt), y = 50 + ex * Math.sin(tilt) + ey * Math.cos(tilt);
    const depth = Math.sin(a); // -1 behind the sun .. 1 in front
    return { i, x: r1(x), y: r1(y), r: r1(7.2 + depth * 1.8), depth, on: i < lit };
  });
  const planet = (q: (typeof planets)[number]) =>
    q.on
      ? `<circle cx="${q.x}" cy="${q.y}" r="${q.r}" fill="url(#p${q.i})"/>`
      : `<circle cx="${q.x}" cy="${q.y}" r="${r1(q.r - 0.6)}" fill="${p.dim}" fill-opacity="${t === 'dark' ? 0.9 : 1}" stroke="${p.ring}" stroke-opacity="0.18" stroke-width="0.8"/>`;
  const grads = planets
    .filter((q) => q.on)
    .map((q) => {
      const c = PLANETS[q.i % PLANETS.length];
      return `<radialGradient id="p${q.i}" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.85"/><stop offset="0.3" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0.85"/></radialGradient>`;
    })
    .join('');
  const all = lit === n;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 3}" height="${size * 3}" viewBox="0 0 100 100">
  <defs>
    <radialGradient id="sun" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#FFF6C7"/><stop offset="0.35" stop-color="${all ? '#7FF0C0' : '#FFD84A'}"/><stop offset="1" stop-color="${all ? '#14B57A' : '#FF9F1C'}"/></radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${all ? '#3DDC97' : '#FFC83D'}" stop-opacity="0.55"/><stop offset="1" stop-color="${all ? '#3DDC97' : '#FFC83D'}" stop-opacity="0"/></radialGradient>
    ${grads}
  </defs>
  <circle cx="50" cy="50" r="40" fill="url(#glow)"/>
  <ellipse cx="50" cy="50" rx="44" ry="15" transform="rotate(-20 50 50)" fill="none" stroke="${p.ring}" stroke-opacity="${t === 'dark' ? 0.35 : 0.25}" stroke-width="1.4" stroke-dasharray="1.4 3.6" stroke-linecap="round"/>
  ${planets.filter((q) => q.depth < 0).map(planet).join('')}
  <circle cx="50" cy="50" r="18" fill="url(#sun)"/>
  <ellipse cx="44" cy="42" rx="6" ry="3.5" fill="#FFFFFF" fill-opacity="0.45" transform="rotate(-30 44 42)"/>
  ${planets.filter((q) => q.depth >= 0).map(planet).join('')}
</svg>`;
}

/** The streak flame: warm when the streak is alive, grey when it isn't. */
export function flameSvg(size: number, alive: boolean, t: Theme) {
  const [a, b, c] = alive ? ['#FFE680', '#FF8A3D', '#FF4F7B'] : t === 'dark' ? ['#8E87BB', '#6B6499', '#565082'] : ['#C9C3E6', '#ADA5D6', '#968DC6'];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 3}" height="${size * 3}" viewBox="0 0 24 24">
  <defs><linearGradient id="f" x1="0.5" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>
  <linearGradient id="fi" x1="0.5" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="${alive ? 0.95 : 0.5}"/><stop offset="1" stop-color="${a}" stop-opacity="${alive ? 0.9 : 0.4}"/></linearGradient></defs>
  <path d="M12 1.6c.6 3.2 2.6 5 4.4 6.9 1.9 2 3.2 4.2 3.2 6.9 0 4.4-3.4 7.4-7.6 7.4s-7.6-3-7.6-7.4c0-2.6 1.2-4.6 2.7-6.1.2 1.7 1 2.9 2.2 3.5-.4-4.1 1.1-8 2.7-11.2z" fill="url(#f)"/>
  <path d="M12.2 11.2c.4 1.8 1.6 2.7 2.5 3.8.8 1 1.2 2 1.2 3.1 0 2.2-1.7 3.7-3.9 3.7s-3.9-1.5-3.9-3.7c0-1.6.8-2.8 1.9-3.7.1.9.5 1.5 1.1 1.8-.1-1.8.4-3.4 1.1-5z" fill="url(#fi)"/>
</svg>`;
}

export type Day = { label: string; kind: 'tick' | 'today' | 'empty'; isToday: boolean };
/** The row of days: day letters above slim bars (letters left out on a short widget). */
export function weekSvg(w: number, h: number, days: Day[], t: Theme, letters: boolean) {
  const p = PAL[t];
  const gap = h >= 28 ? 8 : 5, n = days.length, bw = (w - gap * (n - 1)) / n, bh = h >= 28 ? 10 : 7, by = h - bh;
  const bars = days
    .map((d, i) => {
      const x = r1(i * (bw + gap));
      const bar =
        d.kind === 'tick'
          ? `<rect x="${x}" y="${by}" width="${r1(bw)}" height="${bh}" rx="${bh / 2}" fill="url(#seg)"/>`
          : d.kind === 'today'
            ? `<rect x="${r1(x + 0.75)}" y="${by + 0.75}" width="${r1(bw - 1.5)}" height="${bh - 1.5}" rx="${bh / 2 - 0.75}" fill="none" stroke="${p.today}" stroke-width="1.5"/>`
            : `<rect x="${x}" y="${by}" width="${r1(bw)}" height="${bh}" rx="${bh / 2}" fill="${p.empty}" fill-opacity="${t === 'dark' ? 0.12 : 0.08}"/>`;
      const label = letters
        ? `<text x="${r1(x + bw / 2)}" y="${by - 4}" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="${h >= 28 ? 11 : 8.5}" fill="${d.isToday ? p.ink : p.soft}" fill-opacity="${d.isToday ? 1 : 0.85}">${d.label}</text>`
        : '';
      return label + bar;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}" viewBox="0 0 ${r1(w)} ${h}">
  <defs><linearGradient id="seg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.segA}"/><stop offset="1" stop-color="${p.segB}"/></linearGradient></defs>
  ${bars}
</svg>`;
}
