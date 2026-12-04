/**
 * process-pdf-import
 *
 * POST { "importId": "<uuid>" } with the user's session (Authorization: Bearer <jwt>).
 *
 * 1. Authorises the caller by reading the import through RLS with THEIR session
 *    (only owners/managers of the import's location can see it).
 * 2. Downloads the PDF from the private bucket with the service role (server-only key),
 *    validates it, hashes it; a file already imported at the location is not imported again.
 * 3. Extracts text (unpdf); falls back to OCR only when the text layer is insufficient.
 * 4. Parses rows, matches names against active members, stores rows for review.
 *
 * Never creates shifts. Shifts are created only by confirm_pdf_import after review.
 */
import { createClient } from '@supabase/supabase-js';

import { PdfError } from '../_shared/pdf/extract.ts';
import { OcrUnavailableError, ocrProviderFromEnv } from '../_shared/pdf/ocr.ts';
import { runPdfPipeline, sha256Hex } from '../_shared/pdf/pipeline.ts';
import type { Member } from '../_shared/roster/types.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const env = (key: string) => Deno.env.get(key);
const SUPABASE_URL = env('SUPABASE_URL')!;
const PUBLIC_KEY = env('SUPABASE_ANON_KEY') ?? env('SUPABASE_PUBLISHABLE_KEY')!;
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SUPABASE_SECRET_KEY')!;
const BUCKET = 'roster-imports';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function viennaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date());
}

/**
 * The same file already has an import at this location, so a second one (and with it a
 * second set of shifts) is never created. The redundant upload is removed and the caller
 * is sent to the existing import. If the original PDF had been deleted, this upload
 * becomes its file again.
 */
async function reuseOriginal(
  // deno-lint-ignore no-explicit-any
  admin: any,
  importId: string,
  uploadedPath: string,
  original: { id: string; status: string; file_deleted_at: string | null },
) {
  const { data: upload, error } = await admin
    .from('pdf_imports')
    .delete()
    .eq('id', importId)
    .select('retain_until, file_size_bytes')
    .single();
  if (error) throw error;
  let keep = false;
  if (original.file_deleted_at && original.status !== 'processing') {
    const { data: restored, error: restoreError } = await admin
      .from('pdf_imports')
      .update({
        storage_path: uploadedPath,
        file_size_bytes: upload.file_size_bytes,
        retain_until: upload.retain_until,
        file_deleted_at: null,
      })
      .eq('id', original.id)
      .not('file_deleted_at', 'is', null)
      .select('id');
    if (restoreError) console.error('could not restore the original file', restoreError);
    keep = (restored?.length ?? 0) > 0;
  }
  if (!keep) await admin.storage.from(BUCKET).remove([uploadedPath]);
  return json({ error: 'duplicate_file', existingImportId: original.id }, 422);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'unauthorized' }, 401);

  let importId: string;
  try {
    importId = String((await req.json()).importId ?? '');
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (!UUID.test(importId)) return json({ error: 'bad_request' }, 400);

  // 1. Authorisation through RLS, as the caller.
  const userClient = createClient(SUPABASE_URL, PUBLIC_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: visible, error: visibleError } = await userClient
    .from('pdf_imports')
    .select('id, business_id, location_id, storage_path, status, original_filename')
    .eq('id', importId)
    .maybeSingle();
  if (visibleError || !visible) return json({ error: 'not_found' }, 404);
  // A run that died mid-way leaves the import in 'processing'; after this long it may be retried.
  const STALE_PROCESSING_MS = 10 * 60 * 1000;
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();

  // From here on: trusted server-side work with the service role.
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const fail = async (code: string, message: string, details: Record<string, unknown> = {}) => {
    try {
      await admin
        .from('pdf_imports')
        .update({
          status: 'failed',
          error_details: { code, message, ...details },
          processed_at: new Date().toISOString(),
        })
        .eq('id', importId);
    } catch (e) {
      // Still answer the caller; the stale-processing rule lets the import be retried.
      console.error('could not record import failure', e);
    }
    return json({ status: 'failed', error: code, message, ...details }, 422);
  };

  // Atomic claim: only one concurrent request can move the import into 'processing'.
  const { data: claimed, error: claimError } = await admin
    .from('pdf_imports')
    .update({ status: 'processing', error_details: null })
    .eq('id', importId)
    .or(`status.in.(uploaded,failed),and(status.eq.processing,updated_at.lt.${staleBefore})`)
    .select('id');
  if (claimError) return json({ error: 'processing_error' }, 500);
  if (!claimed || claimed.length === 0) {
    return json({ error: 'already_processed', status: visible.status }, 409);
  }

  try {
    const { data: blob, error: downloadError } = await admin.storage
      .from(BUCKET)
      .download(visible.storage_path);
    if (downloadError || !blob)
      return await fail('file_missing', 'The uploaded file could not be found.');
    const bytes = new Uint8Array(await blob.arrayBuffer());

    const hash = await sha256Hex(bytes);
    const findOriginal = async () => {
      const { data, error } = await admin
        .from('pdf_imports')
        .select('id, status, storage_path, file_deleted_at')
        .eq('location_id', visible.location_id)
        .eq('file_sha256', hash)
        .in('status', ['processing', 'needs_review', 'completed'])
        .neq('id', importId)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    };
    let original = await findOriginal();
    if (!original) {
      const { error: hashError } = await admin
        .from('pdf_imports')
        .update({ file_sha256: hash })
        .eq('id', importId);
      // Unique per location: another request claimed the same file in the meantime.
      if (hashError?.code === '23505') original = await findOriginal();
      if (hashError && !original) throw hashError;
    }
    if (original) return await reuseOriginal(admin, importId, visible.storage_path, original);

    const { data: memberRows, error: membersError } = await admin
      .from('memberships')
      .select('id, profile:profiles(full_name, email)')
      .eq('business_id', visible.business_id)
      .eq('status', 'active');
    if (membersError) throw membersError;
    // Names this location's rosters use: nicknames ("Sam") and labels to ignore.
    const { data: aliasRows, error: aliasError } = await admin
      .from('roster_name_aliases')
      .select('alias, membership_id, ignored')
      .eq('location_id', visible.location_id);
    if (aliasError) throw aliasError;
    const aliasesOf = new Map<string, string[]>();
    const ignoredLabels: string[] = [];
    for (const a of aliasRows ?? []) {
      if (a.ignored) ignoredLabels.push(a.alias);
      else if (a.membership_id)
        aliasesOf.set(a.membership_id, [...(aliasesOf.get(a.membership_id) ?? []), a.alias]);
    }

    const members: Member[] = (memberRows ?? []).map((m) => {
      const profile = m.profile as unknown as { full_name: string; email: string | null } | null;
      return {
        membershipId: m.id,
        name: profile?.full_name || profile?.email?.split('@')[0] || '',
        aliases: aliasesOf.get(m.id) ?? [],
      };
    });

    const result = await runPdfPipeline(bytes, {
      members,
      reference: viennaToday(),
      ocr: ocrProviderFromEnv(env),
      filename: visible.original_filename,
      ignoredLabels,
    });
    const { parsed } = result;
    if (parsed.rows.length === 0) {
      return await fail('no_shifts_found', 'No shifts could be recognised in this PDF.', {
        method: result.method,
        pageCount: result.pageCount,
      });
    }

    // Replace rows of an earlier failed attempt, then store the new ones.
    await admin.from('pdf_import_rows').delete().eq('import_id', importId);
    const { error: insertError } = await admin.from('pdf_import_rows').insert(
      parsed.rows.map((r) => ({
        import_id: importId,
        business_id: visible.business_id,
        location_id: visible.location_id,
        row_index: r.rowIndex,
        page: r.page,
        source_text: r.sourceText,
        extracted_name: r.extractedName,
        matched_membership_id: r.matchedMembershipId,
        match_candidates: r.candidates.map((c) => ({
          membership_id: c.membershipId,
          name: c.name,
          score: c.score,
        })),
        shift_date: r.shiftDate,
        start_time: r.startTime,
        end_time: r.endTime,
        break_minutes: r.breakMinutes,
        break_start: r.breakStart,
        break_end: r.breakEnd,
        confidence: r.confidence,
        validation_errors: r.issues,
        // The automatic match is remembered so a manager's correction can be learned as an alias.
        metadata: { ...r.metadata, autoMatchedMembershipId: r.matchedMembershipId },
      })),
    );
    if (insertError) throw insertError;

    const confidence = parsed.rows.reduce((sum, r) => sum + r.confidence, 0) / parsed.rows.length;
    const summary = {
      layout: parsed.layout,
      rows: parsed.rows.length,
      matched: parsed.rows.filter((r) => r.matchedMembershipId).length,
      unmatched: parsed.rows.filter((r) => !r.matchedMembershipId).length,
      issues: parsed.issues,
      document: parsed.document ?? null,
      ocrProvider: result.method === 'ocr' ? 'configured' : null,
    };
    await admin
      .from('pdf_imports')
      .update({
        status: 'needs_review',
        extraction_method: result.method,
        extraction_result: summary,
        page_count: result.pageCount,
        week_start: parsed.weekStart,
        confidence: Math.round(confidence * 1000) / 1000,
        processed_at: new Date().toISOString(),
        error_details: null,
      })
      .eq('id', importId);

    return json({ status: 'needs_review', method: result.method, ...summary });
  } catch (error) {
    if (error instanceof PdfError) return await fail(error.code, error.message);
    if (error instanceof OcrUnavailableError) return await fail('ocr_unavailable', error.message);
    console.error('process-pdf-import failed', error);
    return await fail('processing_error', 'The PDF could not be processed.');
  }
});
