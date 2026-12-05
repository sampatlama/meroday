# Release and environments

App id: `com.meroday.app` (iOS bundle identifier and Android package). It cannot change after
the first store release. Build config lives in `eas.json`; native settings in `app.json`
(Continuous Native Generation: never edit `ios/` or `android/` by hand).

## Environments

| Environment | Build profile        | EAS environment | Backend                                       | Distribution              |
| ----------- | -------------------- | --------------- | --------------------------------------------- | ------------------------- |
| Local       | `npm start`          | (`.env.local`)  | Local Supabase (`npm run env:local`)          | Simulator / Expo dev      |
| Development | `development`        | `development`   | **Staging** Supabase project                  | Dev client, iOS simulator |
| Dev device  | `development-device` | `development`   | **Staging** Supabase project                  | Dev client, internal      |
| Staging     | `preview`            | `preview`       | **Staging** Supabase project                  | Internal (APK / ad hoc)   |
| Production  | `production`         | `production`    | **Production** project `wqikmpgklapcafmwgwnf` | Store (AAB / App Store)   |

Rule: only `production` builds may talk to the production project. `.env.local` currently
points at production; run `npm run env:local` before local development so a dev session can
never write production data.

`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (publishable key only) are stored as
EAS environment variables per environment, not in git. The service-role key never goes into EAS
variables used by the app.

## One-time setup (needs your Expo / Apple / Google accounts)

1. `npx eas-cli@latest login`, then `npx eas-cli@latest init` (creates the project and adds
   `extra.eas.projectId` to `app.json`).
2. Create a **staging** Supabase project; link and push migrations to it first
   (`supabase link --project-ref <staging-ref>`, `supabase db push`). Show the SQL and get
   approval before pushing to any cloud project.
3. Set variables:
   ```bash
   npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value <url> --environment preview --environment development --visibility plaintext
   npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_KEY --value <publishable-key> --environment preview --environment development --visibility plaintext
   npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value <prod-url> --environment production --visibility plaintext
   npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_KEY --value <prod-publishable-key> --environment production --visibility plaintext
   ```
4. Apple Developer and Google Play Console accounts; fill `submit.production.ios`
   (`ascAppId`, `appleTeamId`) in `eas.json`; add a Play service-account key for Android.
5. Edge functions, secrets and cron per Supabase project: see "Edge functions and cron" below.
6. Hosted Auth and email per project: see "Email (SMTP)" and "Hosted Auth settings" below.
7. Backups: see [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md).

## Email (SMTP)

Supabase's built-in mail service allows only a few emails per hour for the whole project and is
not for production: sign-ups then fail with `429 over_email_send_rate_limit`. Use your own SMTP
provider (this project uses Resend).

1. **Domain.** In Resend > Domains add a _sending subdomain you own_ (for example
   `auth.example.com`; Resend refuses domains you do not control, and `resend.dev` only delivers to
   your own Resend account). Add the DNS records Resend shows (SPF, DKIM, MX) at your DNS host
   (set them to "DNS only" if the host proxies records) and wait until the status is **Verified**.
   If the sender domain is not verified, sign-up fails with `500 unexpected_failure` and Resend logs
   `403 Domain not verified`.
2. **API key.** Create a key with **Sending access** limited to that domain (not Full access).
3. **Supabase** > Authentication > Emails > SMTP Settings > enable custom SMTP:
   host `smtp.resend.com`, port `465`, username `resend`, password = the API key, sender
   `noreply@<verified subdomain>`, sender name "Meroday".
4. **Rate limits** (Authentication > Rate Limits): with custom SMTP, set the email limit to a value that
   matches expected sign-ups (default 30 per hour is a good start for launch).
5. **Test** with a fresh address; check Resend > Logs if no email arrives.

The app shows a dedicated message for `over_email_send_rate_limit` (`errors.emailRateLimited`).
Never paste SMTP passwords or API keys into chats, tickets or git.

## Hosted Auth settings

These live in the dashboard (Authentication), **not** in `supabase/config.jsonc`, which only
configures the local stack. Do not run `supabase config push` against production: it would
overwrite hosted values (for example the Site URL) with the local ones. Check per project
(production and staging):

| Setting (dashboard location)                          | Production value                                                                                         |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| URL Configuration: Site URL                           | Your live web URL                                                                                        |
| URL Configuration: Redirect URLs                      | `<live web URL>/auth-callback`, `<live web URL>/reset-password`, `meroday://**`; no `localhost`/`exp://` |
| Sign In / Providers > Email: Confirm email            | **On** (already on)                                                                                      |
| Email: Secure email change and Secure password change | **On**                                                                                                   |
| Sign In / Providers: Allow new users to sign up       | On; anonymous sign-ins **off**; manual linking off                                                       |
| Password: minimum length                              | **10** or more (the app form enforces 8 minimum; keep the server value at or above it)                   |
| Password: required characters                         | Letters and digits at least                                                                              |
| Password: leaked password protection (HaveIBeenPwned) | **On** (Pro plan feature)                                                                                |
| Rate Limits                                           | Review sign-in, sign-up and email limits (see Email above)                                               |
| Attack Protection: CAPTCHA                            | Recommended before public launch; needs a CAPTCHA widget in the sign-up screen (not built yet)           |
| Sessions: JWT expiry, refresh token rotation          | 3600 s, rotation **On** (defaults; verify)                                                               |
| Email templates                                       | Reviewed, branded, correct language (English and German content is not auto-switched; keep it neutral)   |
| MFA                                                   | Optional; off until the app has an MFA screen                                                            |

Changing the minimum length or character rules can make existing passwords stricter only for new
passwords. If the server rejects a password the form accepted, the app shows `errors.weakPassword`.

### Reset password email template

In Authentication > Emails > Templates > Reset password, every link (button and plain-text
copy) must point to:

```
{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery
```

The default `{{ .ConfirmationURL }}` only works on the device that requested the reset. Deploy
a web build that understands `token_hash` **before** changing the template. The Site URL must
be the live web URL.

## Edge functions and cron

Functions (deployed to production on 2026-12-02; redeploy after every change):

```bash
R=<project-ref>
npx supabase functions deploy send-push --no-verify-jwt --remote=$R
npx supabase functions deploy pdf-retention --no-verify-jwt --remote=$R
npx supabase functions deploy process-pdf-import --remote=$R
```

`send-push` and `pdf-retention` are called by cron without a user, so they skip JWT checks and
authenticate with their own secret header. `process-pdf-import` is called by signed-in users and
keeps JWT verification.

Secrets (never printed or committed). Generate and set without echoing:

```bash
umask 077; printf 'PUSH_DISPATCH_SECRET=%s\nPDF_RETENTION_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > /tmp/secrets.env
npx supabase secrets set --env-file /tmp/secrets.env --remote=$R   # then store the values in your password manager and delete the file
```

Optional secrets: `EXPO_ACCESS_TOKEN` (when Enhanced push security is on in Expo),
`OCR_PROVIDER` and `GOOGLE_VISION_API_KEY` (scanned PDFs only; without them scanned PDFs fail with
`ocr_unavailable`, text PDFs still work).

Cron (`pg_cron` + `pg_net`; URLs and secrets are kept in Vault, so the schedule is not a
migration). Run once per project in the SQL editor with the real values in place of the
placeholders. The script is one transaction and safe to re-run: Vault entries are created or
updated by name, and each job is unscheduled before it is scheduled again, so it never creates
duplicates. `pg_cron` evaluates schedules in **UTC** (no daylight saving, so every run happens
exactly once): `send-push` runs every minute (time-zone independent; reminders compare real
instants and format local times with each location's zone), and `pdf-retention` runs daily at
03:15 UTC (04:15 / 05:15 in Austria, outside working hours).

```sql
begin;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Vault entries: create or update by name.
do $$
declare
  v_entry record;
  v_id uuid;
begin
  for v_entry in
    select * from (values
      ('send_push_url',        'https://<ref>.supabase.co/functions/v1/send-push'),
      ('push_dispatch_secret', '<PUSH_DISPATCH_SECRET>'),
      ('pdf_retention_url',    'https://<ref>.supabase.co/functions/v1/pdf-retention'),
      ('pdf_retention_secret', '<PDF_RETENTION_SECRET>')
    ) as t(name, value)
  loop
    select id into v_id from vault.secrets where name = v_entry.name;
    if v_id is null then
      perform vault.create_secret(v_entry.value, v_entry.name);
    else
      perform vault.update_secret(v_id, v_entry.value);
    end if;
  end loop;
end
$$;

-- Jobs: remove any existing job of the same name, then schedule it.
select cron.unschedule(jobid) from cron.job where jobname in ('send-push', 'pdf-retention');

select cron.schedule('send-push', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-push-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
$job$);

select cron.schedule('pdf-retention', '15 3 * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pdf_retention_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-retention-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pdf_retention_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$job$);

commit;
```

Duplicate notifications: a push is sent at most once per notification and device in normal
operation (unique `push_deliveries(notification_id, device_id)`, `FOR UPDATE SKIP LOCKED` claims,
dedupe keys for reminders), so overlapping runs are safe. One residual window remains: if a run
dies after Expo accepted a message but before the ticket is recorded, the claim expires after
10 minutes and that device can get the message once more (at-least-once delivery, bounded by
the 24 hour cut-off).

Check: `select jobname, schedule, active from cron.job;` and, after a few minutes,
`select status_code, created from net._http_response order by created desc limit 5;` (expect 200).
Function logs: Dashboard > Edge Functions > Logs. Rotating a secret means changing it in both
the function secrets and Vault (`vault.update_secret`).

## Legal links

The Account & privacy screen shows links to the privacy policy, terms and imprint when
`EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_IMPRINT_URL` are set (as
plaintext EAS variables per environment). The same URLs are required in the App Store and Google
Play listings. Drafts of the documents are in `docs/legal/`.

## Support email

`EXPO_PUBLIC_SUPPORT_EMAIL` is the support contact shown as a `mailto:` link on Account &
privacy, in the account-deletion panel and on the public `/delete-account` page (Google Play's
account-deletion URL). It is validated at startup; when it is missing or invalid the app shows a
neutral fallback (contact your business, delete in the app) instead of a broken link. Never
hardcode an address in the code. Set it wherever the app is built:

- **Local:** `.env.local` (git-ignored).
- **EAS (iOS/Android):** plaintext variable per environment, e.g.
  `npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPPORT_EMAIL --value <address> --environment production --visibility plaintext`.
- **Cloudflare (web):** the site is built by Cloudflare from GitHub, so `.env.local` is not
  available there. Add `EXPO_PUBLIC_SUPPORT_EMAIL` (and the Supabase/legal `EXPO_PUBLIC_*`
  values) under the Worker's _Settings → Build → Variables and secrets_. `EXPO_PUBLIC_*` values
  are inlined at build time, so redeploy after changing them.

Verify a web build includes it: open `/delete-account` signed out and check the mail link, or
search the deployed `/_expo/static/js/web/*.js` bundle for the address.

## Public web URL (QR invitations)

QR invitation codes encode `<EXPO_PUBLIC_WEB_URL>/invite?token=…` so phone cameras open the
invitation in a browser. Production value: `https://meroday.sampattv.workers.dev`. Never hardcode
it in code. Set it like the other public variables:

- **EAS (iOS/Android):**
  `npx eas-cli@latest env:create --name EXPO_PUBLIC_WEB_URL --value https://meroday.sampattv.workers.dev --environment production --visibility plaintext`
  (and the matching value for `preview` / `development`).
- **Cloudflare (web):** add it under the Worker's _Settings → Build → Variables and secrets_ and
  redeploy. Without it the web app falls back to the origin it is served from.
- **Local:** optional. On web the dev server origin (e.g. `http://localhost:8082`) is used.

Only `https` URLs are accepted (`http` only for localhost). If none is available, the QR screen
shows a configuration notice instead of a code.

## Email codes (QR invitations)

The QR onboarding signs the employee in with `signInWithOtp` + `verifyOtp` (six-digit code).
Before releasing:

- The project's six-digit OTP email template must contain `{{ .Token }}` in **Magic Link**, and
  also in **Confirm signup** if "Confirm email" is enabled (new addresses get that one).
- Use custom SMTP. Supabase's built-in mailer sends only a few emails per hour.
- Recommended: enable "Confirm email". Link invitations don't rely on it (they require an `otp`
  session), but email invitations accept any confirmed email.

## Error monitoring (Sentry)

Code is in `src/shared/lib/monitoring.ts` and `monitoringScrub.ts`. It is active only in
release builds with `EXPO_PUBLIC_SENTRY_DSN` set; in development or without a DSN it does
nothing. Privacy rules: `sendDefaultPii` is off, emails, JWTs, bearer tokens and
token/code URL parameters are redacted, request data and headers are dropped, and the only user
attribute sent is the Supabase user id. Only unexpected errors (those the app cannot map to a
user-facing message) are reported from React Query.

Setup (needs your Sentry account):

1. Create a Sentry organisation and a React Native project. **Choose the EU data region when
   creating the organisation** (it cannot be moved later); this is the GDPR-friendly option for
   Austrian employee data. Use separate Sentry projects, or at least environments, for staging
   and production.
2. Set EAS variables: `EXPO_PUBLIC_SENTRY_DSN` (plaintext, per environment) and, for source maps,
   `SENTRY_AUTH_TOKEN` (sensitive), `SENTRY_ORG` and `SENTRY_PROJECT` for every build
   environment:
   ```bash
   npx eas-cli@latest env:create --name SENTRY_AUTH_TOKEN --value <token> --environment preview --environment production --visibility sensitive
   ```
3. Do a `preview` build, trigger a test crash on a device, and confirm that the event arrives
   readable (symbolicated) and without personal data. This has **not** been verified yet.
4. Mention Sentry as a processor in the privacy policy and sign Sentry's DPA.

Not covered: Edge Functions (Deno) have no Sentry yet; they log to the Supabase function logs.

## Releasing

```bash
npm run validate && npm run test:integration   # must be green
npx eas-cli@latest build --profile preview --platform all        # staging test build
npx eas-cli@latest build --profile production --platform all     # store build
npx eas-cli@latest submit --profile production --platform all
```

Version numbers: bump `version` in `app.json` for each public release; build number /
version code are managed remotely and auto-incremented for `production`.

## Not done yet

OTA updates (`expo-updates`, `runtimeVersion`, `updates.url`) are not configured; add them
only after the first store build. Error monitoring, privacy policy/terms and backups are tracked
in PRODUCTION_READINESS_REPORT.md.
