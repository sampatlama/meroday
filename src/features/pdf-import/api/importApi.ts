import { FunctionsHttpError } from '@supabase/supabase-js';

import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { storagePath } from '../domain/file';
import type { ReviewRow, RowIssue, RowStatus } from '../domain/review';

/**
 * PDF import data access. Uploads go to the private `roster-imports` bucket with the
 * user's session (storage policies check the business/location folder). Processing runs
 * in the `process-pdf-import` Edge Function; confirmation in `confirm_pdf_import`.
 */

const BUCKET = 'roster-imports';

export type ImportStatus = 'uploaded' | 'processing' | 'needs_review' | 'completed' | 'failed';

/** Document-level facts from the server (timeline rosters): never imported as shifts. */
export interface ImportDocument {
  notes?: string[];
  staffList?: string[];
  openingHours?: { date: string | null; open: string | null; close: string | null }[];
  skippedPages?: { page: number; reason: string }[];
}

export interface PdfImport {
  id: string;
  businessId: string;
  locationId: string;
  storagePath: string;
  originalFilename: string | null;
  status: ImportStatus;
  method: 'text' | 'ocr' | null;
  confidence: number | null;
  weekStart: string | null;
  pageCount: number | null;
  errorCode: string | null;
  summary: {
    rows?: number;
    matched?: number;
    unmatched?: number;
    layout?: string;
    document?: ImportDocument | null;
  } | null;
  createdAt: string;
  importedAt: string | null;
  fileDeleted: boolean;
}

const IMPORT_COLUMNS =
  'id, business_id, location_id, storage_path, original_filename, status, extraction_method, confidence, week_start, page_count, error_details, extraction_result, created_at, imported_at, file_deleted_at';

type ImportRow = {
  id: string;
  business_id: string;
  location_id: string;
  storage_path: string;
  original_filename: string | null;
  status: ImportStatus;
  extraction_method: string | null;
  confidence: number | null;
  week_start: string | null;
  page_count: number | null;
  error_details: { code?: string } | null;
  extraction_result: PdfImport['summary'];
  created_at: string;
  imported_at: string | null;
  file_deleted_at: string | null;
};

function mapImport(r: ImportRow): PdfImport {
  return {
    id: r.id,
    businessId: r.business_id,
    locationId: r.location_id,
    storagePath: r.storage_path,
    originalFilename: r.original_filename,
    status: r.status,
    method: r.extraction_method === 'ocr' ? 'ocr' : r.extraction_method === 'text' ? 'text' : null,
    confidence: r.confidence === null ? null : Number(r.confidence),
    weekStart: r.week_start,
    pageCount: r.page_count,
    errorCode: r.error_details?.code ?? null,
    summary: r.extraction_result,
    createdAt: r.created_at,
    importedAt: r.imported_at,
    fileDeleted: r.file_deleted_at !== null,
  };
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Uploads the PDF and registers the import. Returns the import id. */
export async function uploadRoster(
  client: AppSupabaseClient,
  input: { businessId: string; locationId: string; fileName: string; bytes: Uint8Array },
): Promise<string> {
  const path = storagePath(input.businessId, input.locationId, randomId());
  const upload = await client.storage
    .from(BUCKET)
    .upload(path, input.bytes, { contentType: 'application/pdf', upsert: false });
  if (upload.error) throw upload.error;

  const { data, error } = await client
    .from('pdf_imports')
    .insert({
      business_id: input.businessId,
      location_id: input.locationId,
      storage_path: path,
      original_filename: input.fileName.slice(0, 255),
      file_size_bytes: input.bytes.byteLength,
    })
    .select('id')
    .single();
  if (error) {
    await client.storage.from(BUCKET).remove([path]);
    throw error;
  }
  return data.id;
}

export class ImportProcessingError extends Error {
  constructor(
    public readonly code: string,
    /** For `duplicate_file`: the import that already holds this file. */
    public readonly existingImportId: string | null = null,
  ) {
    super(code);
    this.name = 'ImportProcessingError';
  }
}

/** Runs server-side processing. Throws ImportProcessingError with the server's code. */
export async function processImport(client: AppSupabaseClient, importId: string): Promise<void> {
  const { error } = await client.functions.invoke('process-pdf-import', { body: { importId } });
  if (!error) return;
  if (error instanceof FunctionsHttpError) {
    const body = (await error.context.json().catch(() => ({}))) as {
      error?: string;
      existingImportId?: string;
    };
    throw new ImportProcessingError(body.error ?? 'processing_error', body.existingImportId);
  }
  throw error;
}

export async function fetchImports(
  client: AppSupabaseClient,
  locationId: string,
): Promise<PdfImport[]> {
  const { data, error } = await client
    .from('pdf_imports')
    .select(IMPORT_COLUMNS)
    .eq('location_id', locationId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data ?? []) as unknown as ImportRow[]).map(mapImport);
}

export async function fetchImport(client: AppSupabaseClient, importId: string): Promise<PdfImport> {
  const { data, error } = await client
    .from('pdf_imports')
    .select(IMPORT_COLUMNS)
    .eq('id', importId)
    .single();
  if (error) throw error;
  return mapImport(data as unknown as ImportRow);
}

export interface ImportRowRecord extends ReviewRow {
  page: number;
  sourceText: string | null;
  candidates: { membershipId: string; name: string; score: number }[];
  createdShiftId: string | null;
  /** The shift this row created, as it is now (it may have been edited or cancelled since). */
  shift: LinkedShift | null;
  metadata: Record<string, unknown>;
}

export interface LinkedShift {
  membershipId: string | null;
  startsAt: string;
  endsAt: string;
  status: string;
}

type RowRecord = {
  id: string;
  row_index: number;
  page: number;
  source_text: string | null;
  extracted_name: string | null;
  matched_membership_id: string | null;
  match_candidates: { membership_id: string; name: string; score: number }[];
  shift_date: string | null;
  start_time: string | null;
  end_time: string | null;
  break_minutes: number | null;
  break_start: string | null;
  confidence: number;
  review_status: RowStatus;
  validation_errors: RowIssue[];
  created_shift_id: string | null;
  shift: {
    membership_id: string | null;
    starts_at: string;
    ends_at: string;
    status: string;
  } | null;
  metadata: Record<string, unknown> | null;
};

export async function fetchImportRows(
  client: AppSupabaseClient,
  importId: string,
): Promise<ImportRowRecord[]> {
  const { data, error } = await client
    .from('pdf_import_rows')
    .select(
      'id, row_index, page, source_text, extracted_name, matched_membership_id, match_candidates, shift_date, start_time, end_time, break_minutes, break_start, confidence, review_status, validation_errors, created_shift_id, metadata, shift:shifts(membership_id, starts_at, ends_at, status)',
    )
    .eq('import_id', importId)
    .order('row_index');
  if (error) throw error;
  return ((data ?? []) as unknown as RowRecord[]).map((r) => ({
    id: r.id,
    rowIndex: r.row_index,
    page: r.page,
    sourceText: r.source_text,
    extractedName: r.extracted_name,
    matchedMembershipId: r.matched_membership_id,
    candidates: (r.match_candidates ?? []).map((c) => ({
      membershipId: c.membership_id,
      name: c.name,
      score: c.score,
    })),
    shiftDate: r.shift_date,
    // Postgres "time" comes back as HH:MM:SS.
    startTime: r.start_time?.slice(0, 5) ?? null,
    endTime: r.end_time?.slice(0, 5) ?? null,
    breakMinutes: r.break_minutes,
    breakStart: r.break_start?.slice(0, 5) ?? null,
    confidence: Number(r.confidence),
    reviewStatus: r.review_status,
    issues: r.validation_errors ?? [],
    createdShiftId: r.created_shift_id,
    shift: r.shift
      ? {
          membershipId: r.shift.membership_id,
          startsAt: r.shift.starts_at,
          endsAt: r.shift.ends_at,
          status: r.shift.status,
        }
      : null,
    metadata: r.metadata ?? {},
  }));
}

export interface RowPatch {
  matchedMembershipId?: string | null;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  breakMinutes?: number | null;
  breakStart?: string | null;
  reviewStatus?: Exclude<RowStatus, 'imported'>;
}

export async function updateImportRows(
  client: AppSupabaseClient,
  rowIds: readonly string[],
  patch: RowPatch,
): Promise<void> {
  const update: {
    matched_membership_id?: string | null;
    shift_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    break_minutes?: number | null;
    break_start?: string | null;
    review_status?: Exclude<RowStatus, 'imported'>;
  } = {};
  if ('matchedMembershipId' in patch) update.matched_membership_id = patch.matchedMembershipId;
  if ('shiftDate' in patch) update.shift_date = patch.shiftDate;
  if ('startTime' in patch) update.start_time = patch.startTime;
  if ('endTime' in patch) update.end_time = patch.endTime;
  if ('breakMinutes' in patch) update.break_minutes = patch.breakMinutes;
  if ('breakStart' in patch) update.break_start = patch.breakStart;
  if ('reviewStatus' in patch) update.review_status = patch.reviewStatus;
  const { error } = await client
    .from('pdf_import_rows')
    .update(update)
    .in('id', [...rowIds]);
  if (error) throw error;
}

export interface ConfirmResult {
  created: number;
  duplicates: number;
  scheduleIds: string[];
}

/**
 * Atomically creates shifts from approved rows. Never publishes a week; adds to an already
 * published week only with `allowPublished` (the employees concerned are notified).
 */
export async function confirmImport(
  client: AppSupabaseClient,
  importId: string,
  options: { allowPublished?: boolean } = {},
): Promise<ConfirmResult> {
  const { data, error } = await client.rpc('confirm_pdf_import', {
    p_import_id: importId,
    p_allow_published: options.allowPublished ?? false,
  });
  if (error) throw error;
  const result = data as { created: number; duplicates: number; schedule_ids: string[] };
  return {
    created: result.created,
    duplicates: result.duplicates,
    scheduleIds: result.schedule_ids,
  };
}

/**
 * Takes an imported row out of the schedule (draft shift deleted, published shift
 * cancelled) and returns it as skipped, so it can be restored, edited and scheduled again.
 */
export async function unscheduleImportRow(client: AppSupabaseClient, rowId: string): Promise<void> {
  const { error } = await client.rpc('unschedule_pdf_import_row', { p_row_id: rowId });
  if (error) throw error;
}

/** Deletes only the uploaded PDF. The import, its rows and all shifts stay. */
export async function deleteOriginalPdf(client: AppSupabaseClient, item: PdfImport): Promise<void> {
  const removed = await client.storage.from(BUCKET).remove([item.storagePath]);
  if (removed.error) throw removed.error;
  const { error } = await client.rpc('mark_pdf_import_file_deleted', { p_import_id: item.id });
  if (error) throw error;
}

/** Short-lived link to the original PDF (private bucket). */
export async function originalPdfUrl(client: AppSupabaseClient, path: string): Promise<string> {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

/** Removes an import and its file. Shifts created from it are not touched. */
export async function deleteImport(client: AppSupabaseClient, item: PdfImport): Promise<void> {
  const { error } = await client.from('pdf_imports').delete().eq('id', item.id);
  if (error) throw error;
  await client.storage.from(BUCKET).remove([item.storagePath]);
}

/**
 * Remembers a label printed on bars at this location that never names a working employee
 * (e.g. a visiting manager). Future imports drop it silently; RLS limits this to managers.
 */
export async function ignoreRosterLabel(
  client: AppSupabaseClient,
  scope: { businessId: string; locationId: string; userId: string },
  label: string,
): Promise<void> {
  const { error } = await client.from('roster_name_aliases').insert({
    business_id: scope.businessId,
    location_id: scope.locationId,
    alias: label.trim(),
    membership_id: null,
    ignored: true,
    source: 'manual',
    created_by: scope.userId,
  });
  // Already ignored (unique per location): nothing to do.
  if (error && error.code !== '23505') throw error;
}
