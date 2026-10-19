// Weekly backup, fetched by .github/workflows/weekly-backup.yml (see migration 0015_backup.sql).
// Returns the whole database as JSON, but only to a caller that knows the backup secret.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data, error } = await admin.rpc('backup_dump', { t: req.headers.get('x-backup-secret') ?? '' });
  if (error) {
    const denied = error.message.includes('Not allowed');
    return new Response(denied ? 'Not allowed' : 'Backup failed', { status: denied ? 401 : 500 });
  }
  return Response.json(data);
});
