# 0005 — PDF schedule import

- **Status:** Accepted
- **Date:** 2026-12-01

## Decisions

1. **Server-side processing in a Supabase Edge Function.** The app uploads to private storage and
   calls `process-pdf-import`; OCR keys and the service role stay on the server. The function
   authorizes with the caller's JWT (RLS) before using the service role.
2. **unpdf (pdf.js) for text extraction**, pinned, verified in Deno and the local Edge Runtime.
   Deterministic positioned text first; **OCR only when the text layer is unusable**.
3. **OCR behind an adapter** (`OcrProvider`), Google Cloud Vision on its EU endpoint as the first
   provider. Optional: without credentials scanned files fail clearly.
4. **A pure-TypeScript roster parser** shared by Deno and Jest, so parsing is unit-tested without
   PDFs and fixture-tested with real PDFs.
5. **Review table (`pdf_import_rows`) instead of writing shifts directly.** Every row stores
   confidence and issues; a trigger recomputes blocking errors on every edit; column grants limit
   what the app can change.
6. **Atomic confirmation in Postgres (`confirm_pdf_import`)** creating draft shifts only, skipping
   identical existing shifts, failing on overlaps or published weeks. Publishing stays separate.
7. **Duplicate files by SHA-256**, enforced by the function and a partial unique index.
8. **Retention per business** (`pdf_retention_days`), files purged by a scheduled function while
   import records stay.

## Consequences

- Parsing is heuristic; the review step is mandatory and the original PDF is one tap away.
- Hosted projects need OCR secrets (optional) and a daily schedule for `pdf-retention`.
- Processing is synchronous; large batches would need a queue.
