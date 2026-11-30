# 0003 — Database schema and authorization model

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Meroday is multi-tenant. Users must never see another business's data. Employees may only
see their own published shifts, and managers act only on the locations they manage. The app
talks to Supabase directly, so authorization has to live in the database.

## Decisions

1. **Composite foreign keys including `business_id`** on every child table. Tenant consistency
   is a schema guarantee, not just a policy.
2. **RLS through `SECURITY DEFINER` helpers in a non-exposed `private` schema.** This avoids
   recursive policies on `memberships` and keeps the policies readable. The helpers only reason
   about `auth.uid()`.
3. **Column-level GRANTs** in addition to RLS, so clients can't write server-controlled fields
   (publish metadata, uploader, processing results, notification content).
4. **One `location_id` on memberships** for manager scope (null = all locations) instead of a
   join table. This is simpler and covers the V1 need. If managers need several specific
   locations, add `membership_locations` and update `can_manage_location`.
5. **Business creation and invitations through RPCs.** No client INSERT on businesses,
   memberships or invitations; atomic owner creation; hashed single-use tokens bound to the
   invited, confirmed email.
6. **Schedules are per location and week** (`week_start` is a local Monday `date`). Shift times
   are UTC instants, and a shift belongs to the week in which it starts in local time.
7. **Exclusion constraints** (btree_gist) prevent overlapping shifts per employee and
   overlapping breaks.
8. **Audit log via triggers**, with no FK (it survives deletes), owner-readable only and append-only.
9. **Tests run against the real Supabase Postgres image** (`supabase test db`, pgTAP) with a
   two-business fixture, rather than mocked SQL.

## Consequences

- Every new table must follow the checklist in [PERMISSIONS.md](../PERMISSIONS.md).
- Clients must select explicit columns from `invitations` (`token_hash` isn't readable).
- Running the database tests requires Docker.
- Email delivery of invitation tokens and push delivery of notifications need Edge Functions
  (service role) in later milestones.
