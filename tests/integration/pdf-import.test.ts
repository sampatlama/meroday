/// <reference types="node" />
/**
 * PDF roster import end-to-end against the local Supabase stack (storage + edge runtime):
 * upload → server processing → review → atomic confirmation into draft shifts.
 * Uses the app's own data layer, signed in as ordinary users (no secret keys).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { signUp } from '@/features/auth/api/authApi';
import { createBusiness, createLocation } from '@/features/businesses/api/businessApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import {
  ImportProcessingError,
  confirmImport,
  deleteOriginalPdf,
  fetchImport,
  fetchImportRows,
  fetchImports,
  ignoreRosterLabel,
  originalPdfUrl,
  unscheduleImportRow,
  processImport,
  updateImportRows,
  uploadRoster,
} from '@/features/pdf-import/api/importApi';
import { bulkApprovable, summarize } from '@/features/pdf-import/domain/review';
import { fetchShiftsInRange } from '@/features/scheduling/api/scheduleApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { PASSWORD, appClient, expectErrorKey, uniqueEmail } from './helpers';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(__dirname, '../fixtures/pdf', name)));

async function register(label: string, email = uniqueEmail('pdf')) {
  const client = appClient();
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'de' },
  );
  return { client, userId: session!.user.id };
}

async function processError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ImportProcessingError) return e.code;
    throw e;
  }
  throw new Error('expected processing to fail');
}

describe('PDF roster import', () => {
  let owner: AppSupabaseClient;
  let outsider: AppSupabaseClient;
  let businessId: string;
  let locationId: string;
  const memberIds = new Map<string, string>();
  let importId: string;

  beforeAll(async () => {
    owner = (await register('PDF Owner')).client;
    outsider = (await register('PDF Outsider')).client;
    businessId = await createBusiness(owner, {
      name: 'Kaffeehaus Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Graben 1',
      postalCode: '1010',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    locationId = (await createLocation(owner, businessId, { name: 'Innere Stadt', address: '' }))
      .id;
    // The two people named in fixture 01.
    for (const name of ['Anna Huber', 'Lukas Wimmer']) {
      const email = uniqueEmail('pdf-employee');
      const inv = await createInvitation(owner, {
        businessId,
        email,
        role: 'employee',
        locationId,
      });
      const employee = await register(name, email);
      memberIds.set(name, await acceptInvitation(employee.client, inv.token));
    }
  });

  it('extracts a text-based roster and matches the employees', async () => {
    importId = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: '01-text-grid.pdf',
      bytes: fixture('01-text-grid.pdf'),
    });
    await processImport(owner, importId);

    const item = await fetchImport(owner, importId);
    expect(item).toMatchObject({ status: 'needs_review', method: 'text', weekStart: '2026-11-30' });
    expect(item.confidence).toBeGreaterThan(0.7);

    const rows = await fetchImportRows(owner, importId);
    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => r.matchedMembershipId))).toEqual(new Set(memberIds.values()));
    expect(rows[0]).toMatchObject({
      matchedMembershipId: memberIds.get('Anna Huber'),
      shiftDate: '2026-11-30',
      startTime: '08:00',
      endTime: '16:30',
      breakMinutes: 30,
      reviewStatus: 'pending',
    });
  });

  it('keeps the import private to the business', async () => {
    expect(await fetchImportRows(outsider, importId)).toEqual([]);
    expect(await processError(processImport(outsider, importId))).toBe('not_found');
  });

  it('detects the same file uploaded again and points to the existing import', async () => {
    const again = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: 'copy.pdf',
      bytes: fixture('01-text-grid.pdf'),
    });
    await expect(processImport(owner, again)).rejects.toMatchObject({
      code: 'duplicate_file',
      existingImportId: importId,
    });
    expect((await fetchImports(owner, locationId)).map((i) => i.id)).toEqual([importId]);
  });

  it('does not confirm before every row is decided, then creates draft shifts only', async () => {
    await expectErrorKey(confirmImport(owner, importId), 'errors.importNotReviewed');

    // A manager correction: Lukas's Saturday starts an hour later.
    let rows = await fetchImportRows(owner, importId);
    const saturday = rows.find(
      (r) =>
        r.matchedMembershipId === memberIds.get('Lukas Wimmer') && r.shiftDate === '2026-12-05',
    )!;
    await updateImportRows(owner, [saturday.id], { startTime: '11:00' });

    rows = await fetchImportRows(owner, importId);
    await updateImportRows(
      owner,
      bulkApprovable(rows).map((r) => r.id),
      { reviewStatus: 'approved' },
    );
    rows = await fetchImportRows(owner, importId);
    expect(summarize(rows)).toMatchObject({ approved: 8, pending: 0, canConfirm: true });

    const result = await confirmImport(owner, importId);
    expect(result).toMatchObject({ created: 8, duplicates: 0 });

    const shifts = await fetchShiftsInRange(
      owner,
      businessId,
      '2026-11-29T00:00:00Z',
      '2026-12-08T00:00:00Z',
    );
    expect(shifts).toHaveLength(8);
    const { data: schedules } = await owner
      .from('schedules')
      .select('status')
      .eq('location_id', locationId);
    expect(schedules).toEqual([{ status: 'draft' }]);
    // 11:00 Vienna = 10:00Z in winter.
    expect(
      shifts.some(
        (s) =>
          s.membershipId === memberIds.get('Lukas Wimmer') &&
          s.startsAt.startsWith('2026-12-05T10:00'),
      ),
    ).toBe(true);

    await expectErrorKey(confirmImport(owner, importId), 'errors.importAlreadyConfirmed');
    expect((await fetchImport(owner, importId)).status).toBe('completed');
  });

  it('removes, restores and reschedules shifts, and deletes only the PDF', async () => {
    const shiftCount = async () =>
      (await fetchShiftsInRange(owner, businessId, '2026-11-29T00:00:00Z', '2026-12-08T00:00:00Z'))
        .length;
    const [first] = await fetchImportRows(owner, importId);
    expect(first!.shift).toMatchObject({ status: 'scheduled' });

    await unscheduleImportRow(owner, first!.id);
    expect(await shiftCount()).toBe(7);
    await updateImportRows(owner, [first!.id], { reviewStatus: 'approved' });
    expect(await confirmImport(owner, importId)).toMatchObject({ created: 1, duplicates: 0 });
    expect(await shiftCount()).toBe(8);

    await expect(unscheduleImportRow(outsider, first!.id)).rejects.toBeTruthy();
    await deleteOriginalPdf(owner, await fetchImport(owner, importId));
    expect((await fetchImport(owner, importId)).fileDeleted).toBe(true);
    expect(await shiftCount()).toBe(8);

    // Uploading the same file again restores the PDF of that import; no second import.
    const again = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: '01-text-grid.pdf',
      bytes: fixture('01-text-grid.pdf'),
    });
    expect(await processError(processImport(owner, again))).toBe('duplicate_file');
    const restored = await fetchImport(owner, importId);
    expect(restored.fileDeleted).toBe(false);
    expect(await originalPdfUrl(owner, restored.storagePath)).toContain('token=');
    expect(await shiftCount()).toBe(8);
  });

  it('reports scanned PDFs as needing OCR when no OCR provider is configured', async () => {
    const scanned = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: '02-scanned.pdf',
      bytes: fixture('02-scanned.pdf'),
    });
    expect(await processError(processImport(owner, scanned))).toBe('ocr_unavailable');
  });

  it('never drops unmatched names: they block confirmation until decided', async () => {
    const id = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: '04-multiple-employees.pdf',
      bytes: fixture('04-multiple-employees.pdf'),
    });
    await processImport(owner, id);
    const rows = await fetchImportRows(owner, id);
    const unmatched = rows.filter((r) => !r.matchedMembershipId);
    expect(unmatched.length).toBeGreaterThan(0);
    expect(unmatched.every((r) => r.issues.some((i) => i.code === 'unmatchedEmployee'))).toBe(true);

    await updateImportRows(
      owner,
      unmatched.map((r) => r.id),
      { reviewStatus: 'approved' },
    );
    await updateImportRows(
      owner,
      rows.filter((r) => r.matchedMembershipId).map((r) => r.id),
      { reviewStatus: 'rejected' },
    );
    await expectErrorKey(confirmImport(owner, id), 'errors.importNotReviewed');
  });
});

describe('PDF roster import: timeline plan (bars on a time axis)', () => {
  let owner: AppSupabaseClient;
  let ownerId: string;
  let businessId: string;
  let locationId: string;
  let samuel: string;

  beforeAll(async () => {
    ({ client: owner, userId: ownerId } = await register('Timeline Owner'));
    businessId = await createBusiness(owner, {
      name: 'Imbiss Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Hauptplatz 1',
      postalCode: '9500',
      city: 'Villach',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    locationId = (await createLocation(owner, businessId, { name: 'Filiale', address: '' })).id;
    const email = uniqueEmail('pdf-timeline');
    const inv = await createInvitation(owner, { businessId, email, role: 'employee', locationId });
    samuel = await acceptInvitation((await register('Samuel Berg', email)).client, inv.token);
  });

  it('reads bars, breaks and the week from the file name, then learns a corrected name', async () => {
    const id = await uploadRoster(owner, {
      businessId,
      locationId,
      fileName: 'KW 45 FILIALE 26.pdf',
      bytes: fixture('09-timeline-week.pdf'),
    });
    await processImport(owner, id);

    const item = await fetchImport(owner, id);
    expect(item).toMatchObject({ status: 'needs_review', weekStart: '2026-11-02', pageCount: 2 });
    expect(item.summary).toMatchObject({ layout: 'timeline', rows: 15 });
    expect(item.summary?.document?.openingHours).toHaveLength(7);
    expect(item.summary?.document?.skippedPages).toEqual([{ page: 2, reason: 'blank' }]);

    const rows = await fetchImportRows(owner, id);
    const tuesday = rows.find((r) => r.shiftDate === '2026-11-03' && r.startTime === '07:30')!;
    expect(tuesday).toMatchObject({ breakMinutes: 30, breakStart: '14:00', endTime: '16:30' });
    expect(tuesday.metadata).toMatchObject({ importer: 'pdf-timeline', color: '#ffff00' });
    // "Sam" is not a known name yet: unmatched, never guessed.
    const sam = rows.find((r) => r.extractedName === 'Sam')!;
    expect(sam.matchedMembershipId).toBeNull();

    // The co-label can be ignored for this location.
    await ignoreRosterLabel(owner, { businessId, locationId, userId: ownerId }, 'Gast Chef');
    await ignoreRosterLabel(owner, { businessId, locationId, userId: ownerId }, 'gast chef');

    // The manager picks the employee for "Sam" and approves; everything else is skipped.
    await updateImportRows(owner, [sam.id], {
      matchedMembershipId: samuel,
      reviewStatus: 'approved',
    });
    await updateImportRows(
      owner,
      rows.filter((r) => r.id !== sam.id).map((r) => r.id),
      { reviewStatus: 'rejected' },
    );
    expect((await confirmImport(owner, id)).created).toBe(1);

    const { data: aliases } = await owner
      .from('roster_name_aliases')
      .select('alias, membership_id, ignored, source')
      .eq('location_id', locationId)
      .order('alias');
    expect(aliases).toEqual([
      { alias: 'Gast Chef', membership_id: null, ignored: true, source: 'manual' },
      { alias: 'Sam', membership_id: samuel, ignored: false, source: 'learned' },
    ]);
  });
});
