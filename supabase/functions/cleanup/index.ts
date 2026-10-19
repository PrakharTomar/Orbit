// Nightly storage clean-up, started by pg_cron (see migration 0008_upkeep.sql).
// Deletes old game photos, Hum It recordings, voice notes and year-old daily photos from Storage,
// then marks their rows as 'expired' so the app shows a placeholder instead of a broken link.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Only the scheduled job knows this secret.
  const { data: ok } = await admin.rpc('cleanup_check', { t: req.headers.get('x-cron-secret') ?? '' });
  if (ok !== true) return new Response('Not allowed', { status: 401 });

  const { data: items, error } = await admin.rpc('cleanup_candidates', { max_items: 500 });
  if (error) return new Response(error.message, { status: 500 });

  const photos = (items ?? []).filter((i: any) => i.bucket === 'photos').map((i: any) => i.path as string);
  const voice = (items ?? []).filter((i: any) => i.bucket === 'voice').map((i: any) => i.path as string);
  const removed: { photos: string[]; voice: string[] } = { photos: [], voice: [] };

  for (const [bucket, paths] of [['photos', photos], ['voice', voice]] as const) {
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { error: e } = await admin.storage.from(bucket).remove(chunk);
      if (!e) removed[bucket].push(...chunk);
    }
  }

  const { error: e2 } = await admin.rpc('mark_expired', { photo_paths: removed.photos, voice_paths: removed.voice });
  if (e2) return new Response(e2.message, { status: 500 });
  return Response.json({ photos: removed.photos.length, voice: removed.voice.length });
});
