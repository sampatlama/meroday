/**
 * QR / link invitations end-to-end against the local stack with real Supabase Auth:
 * email ownership via one-time code, one business per account, single use under
 * concurrency, and the app's data layer agreeing with the database.
 */
import {
  accountNeedsPassword,
  setInitialPassword,
  signIn,
  signUp,
} from '@/features/auth/api/authApi';
import {
  createBusiness,
  createLocation,
  fetchMyMemberships,
} from '@/features/businesses/api/businessApi';
import {
  acceptInvitation,
  createInvitation,
  createLinkInvitation,
  fetchInvitations,
  inspectInvitation,
  revokeInvitation,
} from '@/features/invitations/api/invitationApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { PASSWORD, appClient, expectErrorKey, signInWithEmailCode, uniqueEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  userId: string;
  email: string;
}

async function registerWithPassword(label: string): Promise<Actor> {
  const client = appClient();
  const email = uniqueEmail(label);
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'en' },
  );
  return { client, userId: session!.user.id, email };
}

/** A person who verified their email with a code, like on the public QR page. */
async function verifiedByCode(label: string, email = uniqueEmail(label)): Promise<Actor> {
  const client = appClient();
  const { userId } = await signInWithEmailCode(client, email);
  return { client, userId, email };
}

async function onboardBusiness(owner: Actor, name: string) {
  const businessId = await createBusiness(owner.client, {
    name,
    industry: 'hospitality',
    streetAddress: 'Lindengasse 5',
    postalCode: '1070',
    city: 'Wien',
    countryCode: 'AT',
    timezone: 'Europe/Vienna',
  });
  const location = await createLocation(owner.client, businessId, {
    name: 'Hauptlokal',
    address: '',
  });
  return { businessId, locationId: location.id };
}

async function currentUser(client: AppSupabaseClient) {
  const { data } = await client.auth.getUser();
  return data.user;
}

let owner: Actor;
let biz: { businessId: string; locationId: string };
let otherOwner: Actor;
let otherBiz: { businessId: string; locationId: string };

beforeAll(async () => {
  owner = await registerWithPassword('qr-owner');
  biz = await onboardBusiness(owner, 'Gasthaus QR');
  otherOwner = await registerWithPassword('qr-other-owner');
  otherBiz = await onboardBusiness(otherOwner, 'Café Anders');
});

const qr = (business = biz, actor = owner) =>
  createLinkInvitation(actor.client, {
    businessId: business.businessId,
    locationId: business.locationId,
  });

describe('valid QR invitation', () => {
  it('registers a brand-new employee with a verified email, name and password', async () => {
    const inv = await qr();
    expect(inv.token).toMatch(/^[0-9a-f]{64}$/);
    const hours = (new Date(inv.expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    const preview = await inspectInvitation(appClient(), inv.token);
    expect(preview).toMatchObject({
      state: 'valid',
      kind: 'link',
      businessName: 'Gasthaus QR',
      locationName: 'Hauptlokal',
      role: 'employee',
      email: null,
    });

    const employee = await verifiedByCode('qr-new');
    expect(accountNeedsPassword(await currentUser(employee.client))).toBe(true);
    await setInitialPassword(employee.client, PASSWORD);
    expect(accountNeedsPassword(await currentUser(employee.client))).toBe(false);

    const membershipId = await acceptInvitation(employee.client, inv.token, '  Nora   Neu ');
    const memberships = await fetchMyMemberships(employee.client, employee.userId);
    expect(memberships).toEqual([
      expect.objectContaining({
        id: membershipId,
        businessId: biz.businessId,
        role: 'employee',
        locationId: biz.locationId,
      }),
    ]);
    const { data: profile } = await employee.client
      .from('profiles')
      .select('full_name')
      .eq('id', employee.userId)
      .single();
    expect(profile?.full_name).toBe('Nora Neu');

    // The password chosen during registration works for later sign-ins.
    const later = appClient();
    const session = await signIn(later, { email: employee.email, password: PASSWORD });
    expect(session.user.id).toBe(employee.userId);

    // The owner sees it as accepted.
    const rows = await fetchInvitations(owner.client, biz.businessId);
    expect(rows.find((r) => r.id === inv.invitationId)).toMatchObject({
      kind: 'link',
      status: 'accepted',
      email: null,
      acceptedBy: employee.userId,
    });
  });

  it('does not create a duplicate account for an existing address', async () => {
    const existing = await registerWithPassword('qr-existing');
    const inv = await qr();
    const again = await verifiedByCode('qr-existing', existing.email);
    expect(again.userId).toBe(existing.userId);
    // Sign-in metadata never touches an existing account.
    expect(accountNeedsPassword(await currentUser(again.client))).toBe(false);
    await acceptInvitation(again.client, inv.token, 'Existing Person');
    expect(await fetchMyMemberships(again.client, again.userId)).toHaveLength(1);
  });
});

describe('dead QR invitations', () => {
  it('rejects a reused invitation and says it was used', async () => {
    const inv = await qr();
    const first = await verifiedByCode('qr-first');
    await acceptInvitation(first.client, inv.token, 'First');
    const second = await verifiedByCode('qr-second');
    await expectErrorKey(
      acceptInvitation(second.client, inv.token, 'Second'),
      'errors.invitationUsed',
    );
    expect((await inspectInvitation(appClient(), inv.token)).state).toBe('used');
    expect(await fetchMyMemberships(second.client, second.userId)).toEqual([]);
  });

  it('rejects a revoked invitation and says so', async () => {
    const inv = await qr();
    await revokeInvitation(owner.client, inv.invitationId);
    expect(await inspectInvitation(appClient(), inv.token)).toMatchObject({
      state: 'revoked',
      businessName: null,
    });
    const person = await verifiedByCode('qr-revoked');
    await expectErrorKey(
      acceptInvitation(person.client, inv.token, 'Person'),
      'errors.invitationRevoked',
    );
  });

  it('reports unknown tokens as not found', async () => {
    expect((await inspectInvitation(appClient(), 'f'.repeat(64))).state).toBe('not_found');
  });
  // Expiry is covered in supabase/tests/database/180_link_invitations.test.sql, which can
  // move expires_at into the past; clients cannot change an invitation's expiry.
});

describe('verification and business rules', () => {
  it('requires an email verified by code, not just a password sign-up', async () => {
    const inv = await qr();
    // Locally sign-ups are auto-confirmed, so email_confirmed_at alone proves nothing.
    const passwordOnly = await registerWithPassword('qr-password-only');
    await expectErrorKey(
      acceptInvitation(passwordOnly.client, inv.token, 'Pat'),
      'errors.emailNotVerified',
    );
    expect((await inspectInvitation(appClient(), inv.token)).state).toBe('valid');
  });

  it('keeps an account that belongs to another business out', async () => {
    const inv = await qr();
    const busy = await verifiedByCode('qr-busy');
    const elsewhere = await createInvitation(otherOwner.client, {
      businessId: otherBiz.businessId,
      email: busy.email,
      role: 'employee',
      locationId: otherBiz.locationId,
    });
    await acceptInvitation(busy.client, elsewhere.token, 'Busy Bee');

    await expectErrorKey(
      acceptInvitation(busy.client, inv.token, 'Busy Bee'),
      'errors.alreadyInBusiness',
    );
    const memberships = await fetchMyMemberships(busy.client, busy.userId);
    expect(memberships.map((m) => m.businessId)).toEqual([otherBiz.businessId]);
    expect((await inspectInvitation(appClient(), inv.token)).state).toBe('valid');
  });

  it('ties each invitation to exactly its own business', async () => {
    const inv = await qr(otherBiz, otherOwner);
    // The owner of another business can neither see nor revoke it.
    const visible = await fetchInvitations(owner.client, otherBiz.businessId);
    expect(visible).toEqual([]);
    await expect(revokeInvitation(owner.client, inv.invitationId)).rejects.toBeDefined();
    // Nor create QR codes for that business.
    await expectErrorKey(qr(otherBiz, owner), 'errors.forbidden');

    const joiner = await verifiedByCode('qr-joiner-b');
    await acceptInvitation(joiner.client, inv.token, 'Joiner');
    const memberships = await fetchMyMemberships(joiner.client, joiner.userId);
    expect(memberships.map((m) => m.businessId)).toEqual([otherBiz.businessId]);
  });

  it('never lets an employee create QR codes, and QR codes only create employees', async () => {
    const inv = await qr();
    const employee = await verifiedByCode('qr-employee');
    await acceptInvitation(employee.client, inv.token, 'Emp');
    await expectErrorKey(qr(biz, employee), 'errors.forbidden');

    const { error } = await owner.client.rpc('create_link_invitation', {
      p_business_id: biz.businessId,
      p_location_id: biz.locationId,
      // An injected role parameter does not exist; PostgREST finds no such function.
      p_role: 'manager',
    } as never);
    expect(error).not.toBeNull();
    const memberships = await fetchMyMemberships(employee.client, employee.userId);
    expect(memberships[0]?.role).toBe('employee');
  });
});

describe('concurrent acceptance', () => {
  it('lets exactly one of two people use the same QR code', async () => {
    const inv = await qr();
    const [a, b] = await Promise.all([verifiedByCode('qr-race-a'), verifiedByCode('qr-race-b')]);
    const results = await Promise.allSettled([
      acceptInvitation(a.client, inv.token, 'Racer A'),
      acceptInvitation(b.client, inv.token, 'Racer B'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ message: 'invitation has already been used' });

    const joined = [
      ...(await fetchMyMemberships(a.client, a.userId)),
      ...(await fetchMyMemberships(b.client, b.userId)),
    ];
    expect(joined).toHaveLength(1);
  });

  it('lets one account join only one of two businesses at the same moment', async () => {
    const [mine, theirs] = await Promise.all([qr(), qr(otherBiz, otherOwner)]);
    const person = await verifiedByCode('qr-race-two');
    const results = await Promise.allSettled([
      acceptInvitation(person.client, mine.token, 'Two Places'),
      acceptInvitation(person.client, theirs.token, 'Two Places'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await fetchMyMemberships(person.client, person.userId)).toHaveLength(1);
  });
});
