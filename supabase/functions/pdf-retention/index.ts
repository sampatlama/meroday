/**
 * pdf-retention
 *
 * Purges uploaded roster PDFs whose retention period (businesses.pdf_retention_days) has
 * ended. The import record and its reviewed rows are kept; only the file is removed.
 * Also removes profile pictures no profile points at any more (replaced, removed, or the
 * account was deleted), as listed by `list_orphaned_avatars()` (older than one day).
 *
 * Meant to be called on a schedule (e.g. daily via pg_cron + pg_net or an external cron)
 * with the header `x-retention-secret: <PDF_RETENTION_SECRET>`. The secret is an Edge
 * Function secret and is never shipped in the app.
 */
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;
const SECRET = Deno.env.get('PDF_RETENTION_SECRET');

Deno.serve(async (req) => {
  if (!SECRET || req.headers.get('x-retention-secret') !== SECRET) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const avatarsPurged = await purgeOrphanedAvatars(admin);

  const { data: expired, error } = await admin
    .from('pdf_imports')
    .select('id, storage_path')
    .lt('retain_until', new Date().toISOString())
    .is('file_deleted_at', null)
    .limit(100);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  if (!expired || expired.length === 0) return Response.json({ purged: 0, avatarsPurged });

  const { error: removeError } = await admin.storage
    .from('roster-imports')
    .remove(expired.map((e) => e.storage_path));
  if (removeError)
    return new Response(JSON.stringify({ error: removeError.message }), { status: 500 });

  await admin
    .from('pdf_imports')
    .update({ file_deleted_at: new Date().toISOString() })
    .in(
      'id',
      expired.map((e) => e.id),
    );
  return Response.json({ purged: expired.length, avatarsPurged });
});

// deno-lint-ignore no-explicit-any
async function purgeOrphanedAvatars(admin: any): Promise<number> {
  const { data, error } = await admin.rpc('list_orphaned_avatars', { p_limit: 500 });
  if (error || !Array.isArray(data) || data.length === 0) return 0;
  const { error: removeError } = await admin.storage.from('avatars').remove(data as string[]);
  return removeError ? 0 : data.length;
}
