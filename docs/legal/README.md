# Legal documents (DRAFTS)

Drafts of the privacy policy and terms of use, in English and German (German is the legally
relevant version for Austrian users). They describe what the app **actually does today**
(verified against code and migrations on 2026-12-01). **They are not legal advice and must be
reviewed by a lawyer admitted in Austria before publication.**

| File                   | Document                  |
| ---------------------- | ------------------------- |
| `privacy-policy.de.md` | Datenschutzerklärung      |
| `privacy-policy.en.md` | Privacy policy            |
| `terms.de.md`          | Nutzungsbedingungen (B2B) |
| `terms.en.md`          | Terms of use (B2B)        |

## Placeholders you must fill (search for `[[`)

- Operator: company name, legal form, address, company register number (Firmenbuchnummer),
  VAT ID, contact email, privacy contact email. An **Impressum** (§ 5 ECG, § 63 GewO) is also
  required on the website and should be linked in the app and store listings.
- Pricing, payment terms and trial rules (the terms assume a paid B2B subscription).
- Court / venue, notice periods, liability caps (to be set by your lawyer).
- Email provider used for sign-up and password-reset emails (Supabase default SMTP is not for
  production; name the provider you choose).
- Whether you are required to appoint a data protection officer (likely not for a small
  operator, your lawyer decides).

## Facts the drafts rely on (keep true, or update the text)

- Roles: the **business (employer) is the controller** for its employees' schedule and HR data;
  Meroday is the **processor** for that data (Art. 28 GDPR) and controller only for account
  and app-operation data. A **data processing agreement (DPA)** is therefore required and is
  referenced by the terms. It is not drafted here.
- Hosting: Supabase, AWS eu-west-1 (Ireland). Push: Expo push service (US) to Apple/Google.
  OCR (only scanned PDFs, only if configured): Google Cloud Vision EU endpoint. Errors: Sentry
  (EU region, once configured). Web app: Cloudflare. Update this list when processors change.
- Retention: PDFs default 365 days (business can set 30 to 3650); push delivery records 30
  days; push devices removed after 270 days without registering.
- No advertising, no analytics SDKs, no location tracking, no clock-in/payroll.

## Gaps found while drafting (also in PRODUCTION_READINESS_REPORT.md)

1. **FIXED 2026-12-01 (in-app export and deletion exist; see below) — No in-app account deletion and no data export.** Apple (guideline 5.1.1(v)) and Google Play
   require account deletion from within the app, and GDPR Art. 15-20 requires you to honour
   access, erasure and portability requests. The policy currently promises handling by email.
2. **PARTLY FIXED (personal fields are scrubbed on account deletion; a general retention period is still undefined) — `audit_logs` keeps old/new row data (names, emails, phone numbers) with no retention
   period and no foreign key.** That conflicts with erasure and storage limitation (Art. 5(1)(e),
   Art. 17). Needs a retention rule and an anonymisation step on account deletion.
3. **PARTLY FIXED (links appear on the Account & privacy screen when EXPO_PUBLIC_PRIVACY_URL / TERMS / IMPRINT are set; public pages still need hosting) — No in-app links** to privacy policy, terms or Impressum yet, and no public URL (needed for
   both store listings).
4. Notification inbox rows have no retention period (decide one and state it).
