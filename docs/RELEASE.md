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
5. Edge function secrets for each Supabase project (`PUSH_DISPATCH_SECRET`,
   `PDF_RETENTION_SECRET`, OCR key), deploy the three functions, schedule `send-push` and
   `pdf-retention` (see NOTIFICATIONS.md and PDF_IMPORT.md).
6. Hosted Auth settings per project: email confirmation on, secure password change on,
   redirect URL `meroday://**`.

## Legal links

The Account & privacy screen shows links to the privacy policy, terms and imprint when
`EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_IMPRINT_URL` are set (as
plaintext EAS variables per environment). The same URLs are required in the App Store and Google
Play listings. Drafts of the documents are in `docs/legal/`.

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
