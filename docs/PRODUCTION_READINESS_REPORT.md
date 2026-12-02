# Production-readiness report — MeroDay (referred to as "ShiftMate" in the request)

Date: 2026-12-01 · Scope: local stack only (the cloud/production project was not touched).

## Verdict: NOT production-ready

No critical **security** or **data-integrity** test failed. The app is **not releasable** because
whole areas of production preparation do not exist yet (build profiles, monitoring, legal pages,
backup/recovery, environment separation) and because mobile and several functional areas were not
verified on devices. See "Blocking issues".

## What was executed

| Suite                                           | Result                                    |
| ----------------------------------------------- | ----------------------------------------- |
| `tsc --noEmit`, `expo lint`, `expo-doctor` (20) | pass                                      |
| Jest unit/component tests                       | 396 / 396 pass                            |
| pgTAP database tests (RLS, roles, storage, ...) | 313 / 313 pass (transactional)            |
| Integration tests (real Auth, local stack)      | 32 / 32 pass                              |
| Deno edge-function type check, PDF fixtures     | pass (12 / 12)                            |
| Adversarial probe script (this review)          | 155 probes, 153 blocked/expected, 2 noted |

The probe script (`attack.mjs`, kept in the session scratchpad, not in the repo) signs up real
users against the local stack and attacks it with ordinary user JWTs, an anon key, forged and
`alg=none` JWTs, and raw storage requests. It created only `@example.test` users and businesses
(additive; nothing was deleted or reset). It also aged two test invitations via SQL.

## Security results (all blocked unless stated)

- **Cross-business access:** 15 tables read, plus writes, deletes, invites, publish and
  `save_shift` across tenants: all blocked. Cross-business shift assignment is stopped by the
  composite FK `(business_id, membership_id)`, not only by RLS.
- **Employee profile access:** other users' profiles, `employee_details`, memberships and drafts are
  invisible; an employee cannot edit another profile.
- **Schedule editing / publishing:** employees, outsiders, other-business owners, other-location
  managers and `anon` cannot save, update, delete, un-publish or publish. Direct `UPDATE
status='published'` is blocked. Double publish is rejected, so no duplicate notifications.
- **Invitations:** wrong account, reuse (same and third user), expired, revoked, garbage/SQL-ish
  tokens, malformed email, foreign location: all rejected. `token_hash` is not readable. Expired
  tokens are not previewable.
- **Role escalation:** self-promotion, scope widening, self-insert memberships, inviting owners,
  rewriting invitations, forging audit rows, phishing notifications, calling service-only push RPCs:
  all blocked.
- **Sessions:** `anon` is denied on every table and RPC; malformed, tampered-`sub` and `alg=none`
  JWTs are rejected; refresh token is revoked on sign-out.
- **Storage:** bucket is private, 20 MB and PDF-only limits enforced, files immutable (no upsert),
  `../` traversal, root-level and fake-business paths rejected, cross-business and cross-location
  read/sign/list/delete blocked, public URL returns 400, signed URL works for authorised managers.

## Unresolved issues

### Blocking for release

1. **PARTLY FIXED 2026-12-01 (eas.json, app ids, splash, encryption flag added; EAS project init, credentials and store accounts still needed — see RELEASE.md) — No release build configuration.** No `eas.json`; `app.json` has no iOS `bundleIdentifier`,
   Android `package`, versioning, EAS project id or `updates`/`runtimeVersion`. No build can be
   signed or submitted.
2. **PARTLY FIXED 2026-12-01 (profiles and rules defined in RELEASE.md; staging Supabase project and EAS env vars not created yet) — No dev/prod environment separation.** One `.env.local`; it currently points at the **production**
   cloud project, so a dev build would write to production. Need EAS profiles with per-environment
   env, plus a staging Supabase project.
3. **PARTLY FIXED 2026-12-01 (client-side Sentry integration with privacy scrubbing; needs a Sentry account/DSN, a verified test crash, and edge-function monitoring) — No error monitoring** (no Sentry or equivalent in app or edge functions).
4. **PARTLY FIXED 2026-12-01 (drafts in docs/legal/, need lawyer review, company details, in-app links and public URLs) — No privacy policy or terms of service**, and no in-app links to them. Required by both stores
   and by GDPR (employee personal data, push tokens, calendar access, uploaded PDFs).
5. **PARTLY FIXED 2026-12-02 (runbook in BACKUP_RECOVERY.md; production still has NO backups and PITR is off: needs the Pro plan + PITR add-on and a restore rehearsal) — No backup/recovery plan.** Nothing in docs about PITR/backups or a tested restore. Local
   backups exist only on this Mac.
6. **PARTLY FIXED 2026-12-02 (three functions deployed and reject unauthenticated calls; PUSH_DISPATCH_SECRET and PDF_RETENTION_SECRET set; cron jobs send-push (every minute) and pdf-retention (daily 03:15 UTC) installed 2026-12-02 and send-push verified returning 200; pdf-retention not yet observed (first run 03:15 UTC); OCR deferred) — Production Supabase is not deployed/configured:** no edge functions, no secrets
   (`PUSH_DISPATCH_SECRET`, `PDF_RETENTION_SECRET`, OCR key), no cron for `send-push`
   and `pdf-retention`. Without these there are no push notifications, no PDF import, and no PDF retention in production.
7. **PARTLY FIXED 2026-12-02 (custom SMTP via Resend works, redirect URLs set; checklist in RELEASE.md; password rules, leaked-password protection, secure password change still to be set and verified in the dashboard) — Hosted Auth settings unverified.** Local config has email confirmations **off**,
   `secure_password_change` off, minimum password length 8 with no complexity rules. Production values
   must be set and checked; the cloud config has not been compared against `config.jsonc`.
8. **Mobile testing not performed.** Android/iOS layouts, navigation, calendar permission prompts,
   document picker/PDF upload and real push delivery were not exercised in this review (no device
   or emulator session). Push needs a real device and an Expo/EAS build.

### Should fix before release (non-critical)

9. **FIXED 2026-12-01 — Publish over a flaky network** (`ManagerScheduleScreen.tsx`, `publish` mutation). Server publish
   is atomic, but if the response is lost the client has no `onError` reconciliation: the UI stays
   on "draft" and a retry returns "only draft schedules can be published". Refetch the schedule on
   error and treat "already published" as success.
10. **FIXED 2026-12-01 (not yet exercised against a running edge function) — PDF function can strand imports in `processing`.** `process-pdf-import` sets `processing`, and
    if the `fail()` update itself throws (e.g. network blip) the row stays `processing` forever,
    and the function only accepts `uploaded`/`failed`. Add a stale-`processing` timeout/reset. Two
    simultaneous calls can also both pass the status check (no atomic claim).
11. **Uploaded content is not sniffed.** The bucket filters by declared MIME only; a non-PDF with a
    `application/pdf` header is accepted (the edge function rejects it later, as the fixtures show,
    but the file stays stored until retention).
12. **No client network/offline handling** (no `onlineManager`/NetInfo; React Query retries once).
13. **Cross-location assignment is allowed.** A manager at location A1 can assign an employee whose
    membership is at A2 to an A1 shift; the employee then sees that published shift and the A1
    location row. Works, but confirm this is intended and document it.
14. **FIXED 2026-12-01 — Splash screen:** no splash plugin config in `app.json` (only `assets/splash-icon.png`).
15. **CORS `*`** on `process-pdf-import` (low risk as it needs a bearer token; tighten for web).

### Not tested / not verifiable here

- Full manual UI flows (registration through calendar export) on a device; the integration tests
  cover registration, onboarding, invitations, scheduling, publishing, updates and PDF import
  through the data layer, not through screens.
- OCR path (needs a Google Vision key) and real Expo push delivery.
- Real DST nights end to end: covered only by unit tests (both 2026 Europe/Vienna transitions,
  overnight shifts, three device time zones), which pass.
- Duplicate PDF, failed PDF and unmatched-name handling: covered by integration/Deno tests (pass), not
  by UI.
- Deleted/archived employees: publish refuses assignments to inactive members and shifts require an
  active member (read from code and pgTAP); not exercised on a device.

## Checked and fine

- Migrations: 11, ordered; applied cleanly on local; cloud has all 11. `supabase db lint` was not run
  because `db:validate` resets the database, which is forbidden here.
- `.env.local` is git-ignored; no service-role key in `src/`.
- Calendar permissions (iOS/Android) have usage strings; icons exist for iOS/Android adaptive/PWA.

## Suggested order of work

1. Staging project + `eas.json` (development/preview/production), bundle ids, env separation.
2. Deploy migrations (with approval), edge functions, secrets and cron to the new projects; set
   hosted Auth config; enable backups/PITR and rehearse a restore.
3. Add Sentry; add privacy policy and terms with in-app links; splash config.
4. Fix items 9 and 10; then run a full device test pass on iOS and Android.
5. Re-run this review.

## Fix log

- Item 9: `publishSchedule` re-reads the schedule when the RPC errors and returns success if it is
  already published; the screen refetches on error. Unit tests added; the integration test now
  asserts that a retry succeeds without a second notification.
- Item 10: `process-pdf-import` claims the import atomically (conditional update) and retries
  imports stuck in `processing` for over 10 minutes; recording a failure can no longer throw.

## New issues found while drafting legal documents (2026-12-01)

16. **FIXED 2026-12-01; migration 20261205090000 applied to production 2026-12-02 (Profile > Account & privacy; delete_my_account / export_my_data; sole owners must make another member an owner first, whole-business closure stays a manual request; not yet exercised against production) — No account deletion or data export in the app.** Required by Apple (5.1.1(v)) and Google
    Play, and needed to honour GDPR Art. 15-20. Blocking for store submission.
17. **PARTLY FIXED 2026-12-01 (personal fields scrubbed on deletion; general retention period still to define) — `audit_logs` stores old/new row data (names, emails, phones) with no retention period and
    no FK**, which conflicts with erasure (Art. 17) and storage limitation. Define retention and
    anonymise on account deletion.
18. No in-app links to privacy policy, terms or Impressum; no public URLs for the store listings.
19. Notification inbox rows have no retention period.
20. **PARTLY FIXED 2026-12-02 (Team tab: owners can make a member a co-owner; closing a business is still a manual request) — No in-app ownership transfer and no in-app business closure.** A sole owner can now
    promote another member and then delete their own account. Still open: a "close business"
    flow (must also remove stored PDFs through the Storage API) and demoting/removing owners.

## Found while testing business creation (2026-12-02)

21. **FIXED 2026-12-02 — Sign-up failed on production.** First `429 over_email_send_rate_limit`
    (built-in mail limit), then `500 unexpected_failure` because the Resend sender domain was not
    verified. Resolved by verifying an owned domain in Resend; setup documented in RELEASE.md. The
    app now shows a dedicated message for the email rate limit (`errors.emailRateLimited`).
22. **Mail-limited sign-up still has no CAPTCHA or per-user throttle** on the client; add CAPTCHA
    before public launch.
23. **DEFERRED 2026-12-02 — Google Vision OCR for scanned PDFs.** Text PDFs already import; scanned
    PDFs fail with `ocr_unavailable` until a key is set. Priority is now Google Sheets / XLSX / CSV
    schedule import (not built yet), then OCR.
