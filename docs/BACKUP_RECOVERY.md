# Backups and recovery

Status (checked 2026-12-02 with `supabase backups list`): production project
`wqikmpgklapcafmwgwnf` (region eu-west-1) has **no backups and point-in-time recovery (PITR)
is off**. Until that changes, a mistake or an outage can lose all customer data. Fix this before
onboarding real businesses.

## What must be protected

| Data                               | Where                           | Covered by Supabase DB backups? |
| ---------------------------------- | ------------------------------- | ------------------------------- |
| Tables (businesses, shifts, ...)   | Postgres                        | Yes                             |
| Auth users and sessions            | `auth` schema in Postgres       | Yes                             |
| Uploaded roster PDFs               | Storage bucket `roster-imports` | **No** (only object metadata)   |
| Edge function code                 | This repo                       | n/a (redeploy from git)         |
| Edge function secrets, Vault items | Supabase                        | **No**: keep an offline record  |
| Email (SMTP) and Auth settings     | Supabase dashboard              | **No**: see the checklist below |

## Targets (proposed, confirm with the business)

- **RPO** (acceptable data loss): 1 hour with PITR; 24 hours with daily backups only.
- **RTO** (acceptable time to restore): 4 hours.
- **Retention:** 7 days of daily backups (Pro plan), 7 days of PITR. State the same period in
  the privacy policy ("Backups: ..."); erased accounts remain in backups until they expire.

## Setup (dashboard, needs a paid plan)

1. Upgrade the project to **Pro** (daily backups are included; the Free plan has none).
2. Database > Backups > Point in Time > enable the **PITR add-on** (requires at least a Small
   compute instance).
3. Re-run `npx supabase backups list --remote=wqikmpgklapcafmwgwnf`: expect `pitr_enabled: true`
   and a non-empty `backups` list.
4. Optional second copy (protects against losing the Supabase account or project): a scheduled
   logical dump kept encrypted outside Supabase.
   ```bash
   npx supabase db dump --remote=wqikmpgklapcafmwgwnf -f meroday-$(date +%F).sql
   ```
   Dumps contain personal data. Never commit them; encrypt (for example `age` or `gpg`) and
   store them in an EU location with access limited to you.
5. Storage objects (PDFs) are re-creatable by re-uploading and are deleted by the retention
   job anyway, but if they matter, copy the bucket periodically with the Storage S3 endpoint.

## Free-plan strategy (while testing; no real businesses yet)

The Free plan has **no automatic backups and no PITR**, and a project that sees no activity for
about a week is **paused** (data is kept and can be restored from the dashboard for a limited
time, but do not rely on it). While MeroDay only holds test data this is acceptable if you do
the following; before onboarding real businesses upgrade to Pro (daily backups) and add PITR.

1. **Schema and code are already backed up** in git: migrations, functions and docs. A new
   project is rebuilt with `supabase db push` and `supabase functions deploy`.
2. **Logical data dump, weekly and before every risky change** (a migration push, a bulk edit):
   ```bash
   npx supabase db dump --data-only --remote=<ref> -f meroday-data-$(date +%F).sql
   ```
   Keep the files in `~/meroday-backups/` (outside git), encrypted if they contain real people's
   data (`age -p` or `gpg -c`). Keep the last 4 weekly files and delete older ones.
3. **Automate it for free** (optional, not set up): a scheduled GitHub Actions workflow that runs
   the dump against the database _session pooler_ connection string, encrypts the file with an
   `age` public key and uploads it as a private artifact with 30 day retention. The database
   password lives only in GitHub Secrets; the private key stays with you. Dumps contain personal
   data, so never use a public repository.
4. **Secrets and dashboard settings:** keep an offline record (password manager) of function
   secrets, SMTP provider settings and Auth settings; they are not in any dump.
5. **Rehearse restoring on your local stack at least once** (free, no risk to production):
   restore the latest dump into the local Supabase database after `supabase db reset` equivalent
   in a throwaway project, then sign in and open a schedule. Record the result in the table below.
6. **Stay active:** make sure the project is used or visited at least weekly so it is not paused.

Not covered on Free: protection against losing the Supabase account, and any data written
after the last dump. Accept that risk only for test data.

## Restore runbook

Never restore over production first. Rehearse in a new project (or locally) and check the data.

1. **Decide the target time.** Note the incident time and the last known good time.
2. **Dashboard restore:** Database > Backups > pick a daily backup or a PITR timestamp >
   Restore. This replaces the database of the project and causes downtime. To keep production
   untouched, restore into a **new project** instead (Backups > "Restore to new project").
3. **From a dump (logical restore):**
   ```bash
   # in a new, empty project or local stack
   psql "$TARGET_DB_URL" -f meroday-YYYY-MM-DD.sql
   ```
   Then run the migration list check: `npx supabase migration list --remote=<ref>`.
4. **After any restore:**
   - Redeploy the functions (`supabase functions deploy ...`) and confirm secrets and cron jobs
     exist (see "Edge functions and cron" in RELEASE.md); Vault entries and cron jobs live in
     the database, so a restore normally brings them back, but verify.
   - Check Authentication settings and SMTP (they are not in the database).
   - Smoke test: sign in, open a schedule, publish a test schedule on a test business.
   - Users created after the restore point must register again; tell affected businesses.
5. **Rehearsal:** do the whole procedure into a throwaway project once before launch and every
   six months. Record date, duration and result below.

| Date       | Rehearsal type | Duration | Result |
| ---------- | -------------- | -------- | ------ |
| (not done) |                |          |        |

## Account deletion and backups

`delete_my_account()` removes data from the live database only. Backups expire on their own
schedule (see retention above), which the privacy policy must state. If a backup is restored,
re-apply deletions made since that point.
