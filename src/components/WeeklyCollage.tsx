// The weekly collage: every Monday, last week's daily photos from everyone, arranged in one of 24 looks
// (6 layouts x 4 colour schemes) that change every week, posted to the chat.
//
// One phone per group makes it: the database hands out the job (see migration 0027). That phone draws
// the collage off screen, takes a picture of it and posts it to the chat. Once a week's collage is
// posted, the separate daily photos are cleaned up after two weeks, so storage stays small.
import React, { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ImageSourcePropType, Platform, StyleSheet, Text, View, ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useStore } from '../state/store';
import { CollageJob } from '../state/types';
import { seeded } from '../party/text';
import { addDays } from '../lib/daily';
import { shortDate, weekdayShort, weekNumber } from '../lib/dates';
import { fonts } from '../theme';
import { tr } from '../lib/i18n';
import { ErrorBoundary } from './ErrorBoundary';
import { reportError } from '../lib/errors';

export const COLLAGE_W = 360;
export const COLLAGE_H = 450; // 4:5, saved at 1080 x 1350
export const PRESET_COUNT = 24;
const MAX_PHOTOS = 30;

type Photo = CollageJob['photos'][number];
type Palette = {
  name: string;
  bg: string;
  ink: string;
  soft: string;
  card: string;
  line: string;
  a1: string;
  a2: string;
  decor: 'dots' | 'stars' | 'stripes' | 'confetti';
};

const PALETTES: Palette[] = [
  { name: 'Sunset', bg: '#FF7A59', ink: '#1A1446', soft: '#4A2A3A', card: '#FFF6E5', line: '#1A1446', a1: '#FFD23F', a2: '#FF9EC7', decor: 'dots' },
  {
    name: 'Midnight',
    bg: '#1A1446',
    ink: '#FFFFFF',
    soft: '#C9C2F2',
    card: '#FFFFFF',
    line: '#FFFFFF',
    a1: '#FFD23F',
    a2: '#7B63FF',
    decor: 'stars',
  },
  { name: 'Mint', bg: '#B8F2D8', ink: '#1A1446', soft: '#2E5A4A', card: '#FFFFFF', line: '#1A1446', a1: '#6B4EFF', a2: '#FF7A59', decor: 'stripes' },
  {
    name: 'Grape',
    bg: '#6B4EFF',
    ink: '#FFFFFF',
    soft: '#E4DEFF',
    card: '#FFF6E5',
    line: '#1A1446',
    a1: '#FFD23F',
    a2: '#3DDC97',
    decor: 'confetti',
  },
];
const LAYOUTS = ['grid', 'polaroids', 'mosaic', 'film', 'bubbles', 'booth'] as const;
type Layout = (typeof LAYOUTS)[number];

/** Which look a week gets: the layout changes every week, the colours every six weeks; 24 in all. */
export function presetForWeek(week: string): number {
  return ((weekNumber(week) % PRESET_COUNT) + PRESET_COUNT) % PRESET_COUNT;
}
const layoutOf = (preset: number): Layout => LAYOUTS[preset % LAYOUTS.length];
const paletteOf = (preset: number): Palette => PALETTES[Math.floor(preset / LAYOUTS.length) % PALETTES.length];

/** "13–19 Oct", or "27 Oct – 2 Nov" across months. */
export function weekRange(week: string): string {
  const end = addDays(week, 6);
  const [a, b] = [shortDate(week), shortDate(end)];
  return week.slice(5, 7) === end.slice(5, 7) ? `${a.split(' ')[0]}–${b}` : `${a} – ${b}`;
}

/** Up to 30 photos, shared fairly: everyone's first photo, then everyone's second, and so on. */
export function pickPhotos(photos: Photo[], max = MAX_PHOTOS): Photo[] {
  const byMember = new Map<string, Photo[]>();
  for (const p of photos) byMember.set(p.memberId, [...(byMember.get(p.memberId) ?? []), p]);
  const lists = [...byMember.values()];
  const out: Photo[] = [];
  for (let i = 0; out.length < max && lists.some((l) => l.length > i); i++) {
    for (const l of lists) if (l[i] && out.length < max) out.push(l[i]);
  }
  return out;
}

export function collageCaption(week: string, photos: Photo[]): string {
  const people = new Set(photos.map((p) => p.memberId)).size;
  return tr(
    '🖼️ Last week in Orbit · {0} · {1} photos from {2}',
    weekRange(week),
    photos.length,
    people === 1 ? tr('1 friend') : tr('{0} friends', people)
  );
}

// ---------------------------------------------------------------------------------------------------
// Layouts: each places the photos inside the photo area (w x h) and returns boxes to draw.

type Box = { x: number; y: number; w: number; h: number; rot: number; photo: Photo; z: number };

/** The grid (cols x rows) that gives the biggest cells of the given shape (aspect = h / w). */
function bestGrid(n: number, w: number, h: number, aspect = 1, maxCols = 7) {
  let best = { cols: 1, rows: n, cell: 0 };
  for (let cols = 1; cols <= Math.min(maxCols, n); cols++) {
    const rows = Math.ceil(n / cols);
    const cell = Math.min(w / cols, h / rows / aspect);
    if (cell > best.cell) best = { cols, rows, cell };
  }
  return best;
}

/** Positions of n cells in a centred grid (the last row centred too). */
function gridCells(n: number, w: number, h: number, aspect = 1) {
  const { cols, rows, cell } = bestGrid(n, w, h, aspect);
  const cw = cell;
  const ch = cell * aspect;
  const top = (h - rows * ch) / 2;
  const cells: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const inRow = r === rows - 1 ? n - r * cols : cols;
    const left = (w - inRow * cw) / 2;
    cells.push({ x: left + (i % cols) * cw, y: top + r * ch, w: cw, h: ch });
  }
  return cells;
}

function place(layout: Layout, photos: Photo[], w: number, h: number, rand: () => number): Box[] {
  const n = photos.length;
  const jitter = (amount: number) => (rand() * 2 - 1) * amount;
  if (layout === 'grid') {
    return gridCells(n, w, h).map((c, i) => ({ x: c.x + 3, y: c.y + 3, w: c.w - 6, h: c.h - 6, rot: 0, photo: photos[i], z: i }));
  }
  if (layout === 'polaroids') {
    // Polaroids are a bit bigger than their cell, so they overlap like a pile on a table.
    const cells = gridCells(n, w, h, 1.18);
    const grow = n <= 4 ? 1.0 : 1.22;
    return cells.map((c, i) => {
      const pw = Math.min(c.w * grow, w * 0.7);
      const ph = pw * 1.18;
      return {
        x: Math.max(-6, Math.min(w - pw + 6, c.x + (c.w - pw) / 2 + jitter(c.w * 0.1))),
        y: Math.max(-6, Math.min(h - ph + 6, c.y + (c.h - ph) / 2 + jitter(c.h * 0.1))),
        w: pw,
        h: ph,
        rot: jitter(9),
        photo: photos[i],
        z: Math.floor(rand() * 1000),
      };
    });
  }
  if (layout === 'mosaic') {
    // Split the area again and again, along its longer side, in proportion to the photos on each side.
    const out: Box[] = [];
    const split = (x: number, y: number, bw: number, bh: number, list: Photo[]) => {
      if (list.length === 1) {
        out.push({ x: x + 2.5, y: y + 2.5, w: bw - 5, h: bh - 5, rot: 0, photo: list[0], z: out.length });
        return;
      }
      const k = Math.max(1, Math.min(list.length - 1, Math.round(list.length / 2 + jitter(list.length / 5))));
      const ratio = Math.max(0.25, Math.min(0.75, (k / list.length) * (1 + jitter(0.12))));
      if (bw >= bh) {
        split(x, y, bw * ratio, bh, list.slice(0, k));
        split(x + bw * ratio, y, bw * (1 - ratio), bh, list.slice(k));
      } else {
        split(x, y, bw, bh * ratio, list.slice(0, k));
        split(x, y + bh * ratio, bw, bh * (1 - ratio), list.slice(k));
      }
    };
    split(0, 0, w, h, photos);
    return out;
  }
  if (layout === 'film') {
    // Film strips across the page; returned boxes are the frames, strips are drawn around each row.
    let best = { rows: 1, per: n, frame: 0 };
    for (let rows = 1; rows <= 7; rows++) {
      const per = Math.ceil(n / rows);
      const frame = Math.min((w - 12) / per - 4, h / rows - 26);
      if (frame > best.frame) best = { rows, per, frame };
    }
    const { rows, per, frame } = best;
    const stripH = frame + 22;
    const gapY = (h - rows * stripH) / (rows + 1);
    const out: Box[] = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / per);
      const inRow = r === rows - 1 ? n - r * per : per;
      const left = (w - inRow * (frame + 4)) / 2 + 2;
      out.push({ x: left + (i % per) * (frame + 4), y: gapY + r * (stripH + gapY) + 11, w: frame, h: frame, rot: 0, photo: photos[i], z: r });
    }
    return out;
  }
  if (layout === 'bubbles') {
    const cells = gridCells(n, w, h);
    return cells.map((c, i) => {
      const d = Math.min(c.w, c.h) * (n <= 3 ? 0.92 : 0.86 + rand() * 0.3);
      return {
        x: Math.max(0, Math.min(w - d, c.x + (c.w - d) / 2 + jitter(c.w * 0.08))),
        y: Math.max(0, Math.min(h - d, c.y + (c.h - d) / 2 + jitter(c.h * 0.08))),
        w: d,
        h: d,
        rot: 0,
        photo: photos[i],
        z: Math.floor(rand() * 1000),
      };
    });
  }
  // Photo-booth strips: columns of photos on white strips, each a little tilted and staggered.
  let best = { cols: 1, per: n, s: 0 };
  for (let cols = 1; cols <= 8; cols++) {
    const per = Math.ceil(n / cols);
    const s = Math.min((w / cols) * 0.8 - 10, (h - 60) / per - 6); // room for the label and the stagger
    if (s > best.s) best = { cols, per, s };
  }
  const { cols, per, s } = best;
  const colW = w / cols;
  const out: Box[] = [];
  for (let c = 0; c < cols; c++) {
    const count = Math.min(per, n - c * per);
    const stripH = count * (s + 6) + 6 + 20; // + the "orbit" label at the bottom
    const top = Math.max(4, Math.min(h - stripH - 4, (h - stripH) / 2 + (c % 2 ? 10 : -10)));
    const rot = jitter(4);
    for (let k = 0; k < count; k++) {
      out.push({ x: c * colW + (colW - s) / 2, y: top + 6 + k * (s + 6), w: s, h: s, rot, photo: photos[c * per + k], z: c });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------

type CanvasProps = {
  week: string;
  photos: Photo[];
  preset: number;
  groupName: string;
  nameOf: (id: string) => string;
  onImage?: () => void; // called once per photo when it has loaded (or failed)
};

const HEAD = 84;
const FOOT = 40;
const PAD = 14;

/** The collage itself, drawn at 360 x 450. */
export const CollageCanvas = forwardRef<ViewInstance, CanvasProps>(function CollageCanvas({ week, photos, preset, groupName, nameOf, onImage }, ref) {
  const pal = paletteOf(preset);
  const layout = layoutOf(preset);
  const areaW = COLLAGE_W - PAD * 2;
  const areaH = COLLAGE_H - HEAD - FOOT;
  const people = new Set(photos.map((p) => p.memberId)).size;
  const { boxes, decor } = useMemo(() => {
    const rand = seeded(`${week}|${preset}|${photos.length}`);
    // Shuffle so each person's photos are spread around rather than side by side.
    const shuffled = [...photos]
      .map((p) => ({ p, k: rand() }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.p);
    const b = place(layout, shuffled, areaW, areaH, rand).sort((x, y) => x.z - y.z);
    const d = Array.from({ length: 26 }, () => ({
      x: rand() * COLLAGE_W,
      y: rand() * COLLAGE_H,
      s: 5 + rand() * 16,
      r: rand() * 90,
      c: rand() < 0.5 ? pal.a1 : pal.a2,
    }));
    return { boxes: b, decor: d };
  }, [week, preset, photos, layout, areaW, areaH, pal.a1, pal.a2]);

  const filmRows = layout === 'film' ? [...new Set(boxes.map((b) => b.y))] : [];

  return (
    <View ref={ref} collapsable={false} style={[styles.canvas, { backgroundColor: pal.bg }]}>
      {/* Background pattern */}
      {pal.decor === 'stripes'
        ? Array.from({ length: 14 }, (_, i) => (
            <View key={i} style={[styles.stripe, { left: i * 46 - 160, backgroundColor: i % 2 ? pal.a1 : pal.a2 }]} />
          ))
        : decor.map((d, i) =>
            pal.decor === 'stars' ? (
              <Text key={i} style={{ position: 'absolute', left: d.x, top: d.y, fontSize: d.s, color: d.c, opacity: 0.85 }}>
                ✦
              </Text>
            ) : (
              <View
                key={i}
                style={{
                  position: 'absolute',
                  left: d.x,
                  top: d.y,
                  width: d.s,
                  height: pal.decor === 'confetti' ? d.s / 2.5 : d.s,
                  borderRadius: pal.decor === 'confetti' ? 2 : d.s,
                  backgroundColor: d.c,
                  opacity: 0.8,
                  transform: [{ rotate: `${d.r}deg` }],
                }}
              />
            )
          )}

      {/* Title */}
      <View style={styles.head}>
        <Text style={[styles.kicker, { color: pal.soft }]} numberOfLines={1}>
          {tr('LAST WEEK IN {0}', groupName.toUpperCase())}
        </Text>
        <View style={[styles.titlePill, { backgroundColor: pal.card, borderColor: pal.line }]}>
          <Text style={[styles.title, { color: '#1A1446' }]}>{weekRange(week)}</Text>
        </View>
      </View>

      {/* Photos */}
      <View style={{ position: 'absolute', left: PAD, top: HEAD, width: areaW, height: areaH }}>
        {filmRows.map((y) => {
          const row = boxes.filter((b) => b.y === y);
          const holes = Math.floor((COLLAGE_W + 40) / 14);
          return (
            <View key={y} style={[styles.film, { top: y - 11, height: row[0].h + 22, left: -PAD - 20 }]}>
              {[0, 1].map((side) => (
                <View key={side} style={[styles.holes, side ? { bottom: 3 } : { top: 3 }]}>
                  {Array.from({ length: holes }, (_, i) => (
                    <View key={i} style={styles.hole} />
                  ))}
                </View>
              ))}
            </View>
          );
        })}
        {layout === 'booth' &&
          [...new Set(boxes.map((b) => b.x))].map((x) => {
            // A strip is drawn as one tilted card with its photos inside, so they tilt together.
            const col = boxes.filter((b) => b.x === x);
            const top = Math.min(...col.map((b) => b.y));
            const bottom = Math.max(...col.map((b) => b.y + b.h));
            return (
              <View
                key={x}
                style={{
                  position: 'absolute',
                  left: x - 6,
                  top: top - 6,
                  width: col[0].w + 12,
                  height: bottom - top + 26,
                  backgroundColor: pal.card,
                  borderRadius: 4,
                  borderWidth: 2,
                  borderColor: pal.line,
                  transform: [{ rotate: `${col[0].rot}deg` }],
                }}
              >
                {col.map((b, i) => (
                  <PhotoBox key={i} box={{ ...b, x: b.x - x + 4, y: b.y - top + 4, rot: 0 }} layout={layout} pal={pal} label="" onImage={onImage} />
                ))}
                <Text style={[styles.boothLabel, { top: bottom - top + 7 }]}>orbit</Text>
              </View>
            );
          })}
        {layout !== 'booth' &&
          boxes.map((b, i) => (
            <PhotoBox
              key={i}
              box={b}
              layout={layout}
              pal={pal}
              label={`${nameOf(b.photo.memberId)} · ${weekdayShort(b.photo.day)}`}
              onImage={onImage}
            />
          ))}
      </View>

      {/* Footer */}
      <View style={styles.foot}>
        <Text style={[styles.footText, { color: pal.ink }]}>
          {tr('📸 {0} photos · {1}', photos.length, people === 1 ? tr('1 friend') : tr('{0} friends', people))}
        </Text>
        <Text style={[styles.brand, { color: pal.ink }]}>orbit</Text>
      </View>
    </View>
  );
});

function PhotoBox({ box, layout, pal, label, onImage }: { box: Box; layout: Layout; pal: Palette; label: string; onImage?: () => void }) {
  const once = useRef(false);
  const done = () => {
    if (once.current) return;
    once.current = true;
    onImage?.();
  };
  const img = (style: object) => (
    <Image source={box.photo.photo as ImageSourcePropType} style={style} resizeMode="cover" onLoadEnd={done} onError={done} fadeDuration={0} />
  );
  const at = { position: 'absolute' as const, left: box.x, top: box.y, width: box.w, height: box.h, transform: [{ rotate: `${box.rot}deg` }] };
  if (layout === 'polaroids') {
    const pad = Math.max(3, box.w * 0.06);
    return (
      <View style={[at, styles.polaroid, { backgroundColor: pal.card, padding: pad }]}>
        {img({ width: box.w - pad * 2 - 2, height: box.w - pad * 2 - 2 })}
        <Text
          style={[
            styles.polaroidText,
            { fontSize: Math.max(6, Math.min(11, box.w / 9)), bottom: Math.max(1, (box.h - box.w - Math.min(11, box.w / 9)) / 2 - 1) },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
    );
  }
  if (layout === 'bubbles') {
    return (
      <View
        style={[
          at,
          { borderRadius: box.w, borderWidth: 3, borderColor: box.z % 2 ? pal.a1 : pal.card, overflow: 'hidden', backgroundColor: pal.card },
        ]}
      >
        {img({ width: '100%', height: '100%' })}
      </View>
    );
  }
  const radius = layout === 'grid' ? 10 : layout === 'mosaic' ? 6 : 2;
  const border = layout === 'film' ? 0 : layout === 'booth' ? 0 : 2;
  return (
    <View style={[at, { borderRadius: radius, borderWidth: border, borderColor: pal.line, overflow: 'hidden', backgroundColor: '#222' }]}>
      {img({ width: '100%', height: '100%' })}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------

/** Makes and posts last week's collage, once, when this phone is given the job. Draws nothing visible. */
export function WeeklyCollageMaker() {
  const { status, group, members, collageJob, postCollage } = useStore();
  const [work, setWork] = useState<{ job: CollageJob; photos: Photo[]; preset: number } | null>(null);
  const asked = useRef<string | null>(null);
  const shot = useRef<ViewInstance | null>(null);
  const loaded = useRef(0);
  const finished = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' || status !== 'ready' || !group || asked.current === group.id) return;
    let gone = false;
    // Wait for the app to settle after opening first.
    const t = setTimeout(async () => {
      asked.current = group.id;
      const job = await collageJob();
      if (gone || !job || !job.photos.length) return;
      loaded.current = 0;
      finished.current = false;
      setWork({ job, photos: pickPhotos(job.photos), preset: presetForWeek(job.week) });
    }, 5000);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, group?.id]);

  async function finish() {
    if (!work || finished.current) return;
    finished.current = true;
    await new Promise((r) => setTimeout(r, 400)); // let the last pictures draw
    try {
      if (shot.current) {
        const uri = await captureRef(shot.current, { format: 'jpg', quality: 0.92, result: 'tmpfile', width: 1080, height: 1350 });
        await postCollage(work.job, uri, work.preset, collageCaption(work.job.week, work.photos));
      }
    } catch (e) {
      // Another phone can take the job over in 10 minutes; we just hear about it.
      reportError(e, 'weekly collage');
    } finally {
      setWork(null);
    }
  }

  // Post when every photo has loaded, or after 25 seconds with whatever has.
  useEffect(() => {
    if (!work) return;
    const t = setTimeout(finish, 25_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work]);

  if (!work) return null;
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '';
  return (
    <View style={styles.offscreen} pointerEvents="none">
      <ErrorBoundary local>
        <CollageCanvas
          ref={shot}
          week={work.job.week}
          photos={work.photos}
          preset={work.preset}
          groupName={group?.name ?? 'Orbit'}
          nameOf={nameOf}
          onImage={() => {
            loaded.current += 1;
            if (loaded.current >= work.photos.length) finish();
          }}
        />
      </ErrorBoundary>
    </View>
  );
}

/** Every look side by side with sample photos (web only, opened with ?collage-preview). */
export function CollagePreview({ photos }: { photos: ImageSourcePropType[] }) {
  const names = ['Aman', 'Riya', 'Kabir', 'Zoya', 'Dev', 'Ishaan'];
  const counts = [30, 7, 18, 3, 12, 24];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 12, backgroundColor: '#eee' }}>
      {Array.from({ length: PRESET_COUNT }, (_, preset) => {
        const n = counts[preset % counts.length] + (preset % 5);
        const list: Photo[] = Array.from({ length: Math.min(30, n) }, (_, i) => ({
          memberId: names[i % names.length],
          day: addDays('2026-10-12', i % 7),
          photo: photos[i % photos.length],
        }));
        return (
          <View key={preset} nativeID={`preset-${preset}`}>
            <CollageCanvas week={addDays('2026-10-12', 7 * preset)} photos={list} preset={preset} groupName="The Gang" nameOf={(id) => id} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { width: COLLAGE_W, height: COLLAGE_H, overflow: 'hidden' },
  offscreen: { position: 'absolute', left: -5000, top: 0, width: COLLAGE_W, height: COLLAGE_H },
  stripe: { position: 'absolute', top: -120, width: 18, height: COLLAGE_H + 240, opacity: 0.5, transform: [{ rotate: '35deg' }] },
  head: { position: 'absolute', left: PAD, right: PAD, top: 12, height: HEAD - 16, alignItems: 'center', justifyContent: 'center', gap: 6 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 2 },
  titlePill: { borderWidth: 2.5, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 4 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  foot: {
    position: 'absolute',
    left: PAD + 2,
    right: PAD + 2,
    bottom: 10,
    height: FOOT - 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  brand: { fontFamily: fonts.display, fontSize: 18, letterSpacing: -0.5 },
  polaroid: {
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  polaroidText: { position: 'absolute', left: 2, right: 2, fontFamily: fonts.bodyBold, color: '#1A1446', textAlign: 'center' },
  film: { position: 'absolute', width: COLLAGE_W + 40, backgroundColor: '#141018' },
  holes: { position: 'absolute', left: 4, right: 0, flexDirection: 'row', gap: 6 },
  hole: { width: 8, height: 5, borderRadius: 1.5, backgroundColor: '#F5F0E6' },
  boothLabel: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: fonts.display, fontSize: 11, color: '#1A1446' },
});
