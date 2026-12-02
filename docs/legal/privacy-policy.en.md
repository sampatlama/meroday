# Privacy policy – Meroday

> DRAFT for legal review. Last updated: [[date]]. German version prevails for users in Austria.

## 1. Who is responsible?

Meroday is a workforce scheduling app operated by **[[Company name, legal form]]**,
[[address]], [[Firmenbuchnummer / VAT ID]], email: [[privacy@…]] ("we").

Two roles matter:

- **For your account and for operating the app** (sign-in, security, error reports) we are the
  controller under the GDPR.
- **For the schedule and employee data a business enters** (names, shifts, contact data,
  uploaded rosters) the **business that invited you (your employer) is the controller**. We
  process that data only on the business's behalf and instructions (Art. 28 GDPR, data
  processing agreement). For questions about what your employer does with your data, contact
  your employer first.

## 2. What data we process

| Data                                   | Details                                                                                                                                | Purpose                                                     | Legal basis                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Account                                | Full name, email address, language, password (stored only as a hash by our authentication provider), sign-in sessions                  | Create and secure your account                              | Art. 6(1)(b) contract                                                  |
| Business                               | Business name, industry, address, country, time zone, locations, departments, positions                                                | Provide the service to the business                         | Art. 6(1)(b)                                                           |
| Membership                             | Your role (owner, manager, employee), location, status, invitation (email, role, expiry; the invitation code is stored only as a hash) | Access control and onboarding                               | Art. 6(1)(b) / (f)                                                     |
| Employee details (entered by managers) | Employee number, phone, employment type, contracted weekly hours, start and end date, department, default position                     | Planning shifts                                             | Employer: Art. 6(1)(b) / (f), Austrian labour law; we act as processor |
| Schedules and shifts                   | Shifts, breaks, positions, notes, publication status, **planned** working hours                                                        | Create, publish and show schedules, calculate planned hours | as above                                                               |
| Uploaded rosters (PDF)                 | The PDF file, extracted rows, matches to employees                                                                                     | Import schedules from PDF                                   | as above                                                               |
| Notifications                          | In-app messages about published or changed schedules and reminders, your notification preferences                                      | Inform you of schedule changes                              | Art. 6(1)(b) / (f)                                                     |
| Push devices                           | A random installation ID, push token, platform (iOS/Android), app version                                                              | Deliver push notifications you enabled                      | Art. 6(1)(a) consent (you enable them in the OS prompt)                |
| Audit log                              | Who changed what and when, including previous and new values of schedule and member data                                               | Security, traceability, dispute resolution                  | Art. 6(1)(f)                                                           |
| Error reports                          | Technical error data and device/app version; your internal user ID. Emails, tokens and request contents are removed before sending     | Find and fix faults                                         | Art. 6(1)(f)                                                           |

We do **not** use advertising or analytics trackers, do not collect location data, and do not
record working time or calculate pay. Hours shown in the app are **planned** hours only.

### Calendar access

If you choose to add shifts to your phone's calendar, the app asks for calendar permission. It
creates and updates only the events it created, in the calendar you choose. Your other calendar
entries are not changed, and calendar contents are not sent to our servers.

### Notifications

Push messages show generic text only. They contain no names, times or places. Details are loaded
in the app after you open it. You can turn notifications off at any time in the app or in your
phone settings.

## 3. Who receives data (processors)

| Recipient                         | Purpose                                                                                | Location                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Supabase (infrastructure on AWS)  | Database, authentication, file storage, server functions                               | EU (Ireland, eu-west-1)                                                                |
| Expo (650 Industries, Inc.)       | Delivery of push notifications; app build and distribution service                     | USA (transfer based on standard contractual clauses / adequacy decision as applicable) |
| Apple, Google                     | Push delivery to your device; app stores                                               | worldwide, under their terms                                                           |
| Google Cloud Vision (EU endpoint) | Text recognition for **scanned** PDFs only, and only if the business uses this feature | EU                                                                                     |
| Sentry                            | Error reports                                                                          | EU region [[confirm after setup]]                                                      |
| Cloudflare                        | Hosting of the web version                                                             | worldwide edge network                                                                 |
| [[email provider]]                | Sending sign-up and password-reset emails                                              | [[location]]                                                                           |

Within a business, managers see the data of their location and owners see the whole business.
Employees see only their own shifts and the information needed to work. Different businesses
cannot see each other's data. We do not sell data.

## 4. How long we keep data

- Account and business data: while the account or business exists, then deleted or anonymised
  as described in section 6, unless law requires retention.
- Uploaded roster PDFs: deleted automatically after the period the business sets (default
  365 days, 30 to 3650 days). Extracted rows and resulting shifts remain as schedule data.
- Push delivery records: 30 days. Push devices not seen for 270 days are removed.
- Audit log: [[retention period to be defined]].
- Error reports: [[period set in Sentry, e.g. 90 days]].
- Backups: [[period]].

## 5. Security

Connections are encrypted (TLS). Data is separated per business by database-level access rules
(row level security). Uploaded files are stored in a private area and only accessible to
authorised managers. The session on your phone is kept in the secure storage of iOS (Keychain)
or Android (Keystore).

## 6. Your rights

You can request **access, correction, erasure, restriction, data portability** and **object**
to processing based on legitimate interests (Art. 15 to 21 GDPR). Where consent is the basis
(push notifications) you can withdraw it at any time with effect for the future.

Please send requests to [[privacy@…]]. Where your employer is the controller, we forward the
request to them or support them in answering it.

You can **export your data** and **delete your account** yourself in the app under
Profile > Account & privacy. Deleting your account removes your profile, memberships, employee
details, notifications and devices. Your shifts stay in the business's schedule as open shifts
without your name, and entries in the audit log and invitations that name you are anonymised. The
only owner of a business cannot delete the account in the app; contact us to transfer ownership or
close the business.

You may complain to the Austrian supervisory authority: **Datenschutzbehörde**,
Barichgasse 40–42, 1030 Vienna, www.dsb.gv.at, or to the authority of your habitual residence.

## 7. Children

Meroday is intended for working people. It is not directed at persons under 16 and we do not
knowingly collect their data.

## 8. Changes

We will update this policy when the app or the law changes and will inform you in the app for
material changes.
