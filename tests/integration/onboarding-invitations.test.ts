/**
 * Owner onboarding and the invitation workflow end-to-end against the local stack.
 * Every permission is decided by the backend; these tests make sure the app's data
 * layer and the database agree.
 */
import { signOut, signUp } from '@/features/auth/api/authApi';
import {
  createBusiness,
  createLocation,
  fetchLocations,
  fetchMyMemberships,
} from '@/features/businesses/api/businessApi';
import { decideAccess } from '@/features/businesses/domain/access';
import { fetchTeam } from '@/features/employees/api/teamApi';
import {
  acceptInvitation,
  createInvitation,
  fetchPendingInvitations,
  previewInvitation,
  revokeInvitation,
} from '@/features/invitations/api/invitationApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { PASSWORD, appClient, uniqueEmail, expectErrorKey } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  userId: string;
  email: string;
}

async function register(label: string, fullName = label): Promise<Actor> {
  const client = appClient();
  const email = uniqueEmail(label);
  const { session } = await signUp(
    client,
    { fullName, email, password: PASSWORD },
    { locale: 'de' },
  );
  return { client, userId: session!.user.id, email };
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
    address: 'Lindengasse 5, 1070 Wien',
  });
  return { businessId, locationId: location.id };
}

const access = async (actor: Actor, preferred: string | null = null) => {
  const memberships = await fetchMyMemberships(actor.client, actor.userId);
  const locations = await fetchLocations(
    actor.client,
    memberships.map((m) => m.businessId),
  );
  const counts = new Map<string, number>();
  for (const l of locations) counts.set(l.businessId, (counts.get(l.businessId) ?? 0) + 1);
  return decideAccess(memberships, preferred, counts);
};

describe('business onboarding', () => {
  it('walks an owner from registration to the manager experience', async () => {
    const owner = await register('onboard-owner');
    expect(await access(owner)).toEqual({ kind: 'noBusiness' });

    const businessId = await createBusiness(owner.client, {
      name: 'Gasthaus Linde',
      industry: 'hospitality',
      streetAddress: 'Lindengasse 5',
      postalCode: '1070',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    const midway = await access(owner);
    expect(midway).toMatchObject({
      kind: 'needsLocation',
      membership: { role: 'owner', businessId },
    });

    const { data: business } = await owner.client
      .from('businesses')
      .select('name, industry, country_code, timezone, postal_code')
      .eq('id', businessId)
      .single();
    expect(business).toEqual({
      name: 'Gasthaus Linde',
      industry: 'hospitality',
      country_code: 'AT',
      timezone: 'Europe/Vienna',
      postal_code: '1070',
    });

    await createLocation(owner.client, businessId, { name: 'Hauptlokal', address: '' });
    expect(await access(owner)).toMatchObject({ kind: 'ready', experience: 'manager' });
  });
});

describe('invitation workflow', () => {
  let owner: Actor;
  let biz: { businessId: string; locationId: string };

  beforeAll(async () => {
    owner = await register('inv-owner', 'Olga Owner');
    biz = await onboardBusiness(owner, 'Kaffeehaus Test');
  });

  it('owner invites a manager who accepts and gets the manager experience', async () => {
    const managerEmail = uniqueEmail('inv-manager');
    const inv = await createInvitation(owner.client, {
      businessId: biz.businessId,
      email: managerEmail,
      role: 'manager',
      locationId: biz.locationId,
    });
    expect(inv.token).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(inv.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);

    // The invitee opens the link before having an account.
    const anonymous = appClient();
    expect(await previewInvitation(anonymous, inv.token)).toMatchObject({
      businessName: 'Kaffeehaus Test',
      role: 'manager',
      email: managerEmail,
    });

    // Registers with the invited email and accepts.
    const client = appClient();
    const { session } = await signUp(
      client,
      { fullName: 'Max Manager', email: managerEmail, password: PASSWORD },
      { locale: 'de' },
    );
    const manager: Actor = { client, userId: session!.user.id, email: managerEmail };
    await acceptInvitation(manager.client, inv.token);
    expect(await access(manager)).toMatchObject({
      kind: 'ready',
      experience: 'manager',
      membership: { role: 'manager', businessId: biz.businessId, locationId: biz.locationId },
    });

    // Single use: the link is now dead, even for the same user, and says why.
    await expectErrorKey(acceptInvitation(manager.client, inv.token), 'errors.invitationUsed');
    expect(await previewInvitation(appClient(), inv.token)).toBeNull();

    // The new manager can invite employees to their location, but not managers.
    await expect(
      createInvitation(manager.client, {
        businessId: biz.businessId,
        email: uniqueEmail('x'),
        role: 'employee',
        locationId: biz.locationId,
      }),
    ).resolves.toMatchObject({ token: expect.any(String) });
    await expectErrorKey(
      createInvitation(manager.client, {
        businessId: biz.businessId,
        email: uniqueEmail('y'),
        role: 'manager',
        locationId: biz.locationId,
      }),
      'errors.forbidden',
    );
  });

  it('only the invited email can accept, and the employee gets the employee experience', async () => {
    const employeeEmail = uniqueEmail('inv-employee');
    const inv = await createInvitation(owner.client, {
      businessId: biz.businessId,
      email: employeeEmail,
      role: 'employee',
      locationId: biz.locationId,
    });

    // Someone else holding the link cannot use it.
    const intruder = await register('intruder');
    await expectErrorKey(acceptInvitation(intruder.client, inv.token), 'errors.invitationInvalid');
    expect(await access(intruder)).toEqual({ kind: 'noBusiness' });

    const employee = await register('placeholder');
    await signOut(employee.client);
    const client = appClient();
    const { session } = await signUp(
      client,
      { fullName: 'Emma Employee', email: employeeEmail, password: PASSWORD },
      { locale: 'de' },
    );
    const emma: Actor = { client, userId: session!.user.id, email: employeeEmail };
    await acceptInvitation(emma.client, inv.token);
    expect(await access(emma)).toMatchObject({
      kind: 'ready',
      experience: 'employee',
      membership: { role: 'employee', businessName: 'Kaffeehaus Test' },
    });

    // Employees cannot invite anybody, including themselves under another address.
    await expectErrorKey(
      createInvitation(emma.client, {
        businessId: biz.businessId,
        email: uniqueEmail('emma-alt'),
        role: 'manager',
        locationId: null,
      }),
      'errors.forbidden',
    );

    // The owner sees the new team member; the employee cannot list the team.
    const team = await fetchTeam(owner.client, biz.businessId);
    expect(team.map((m) => m.email)).toContain(employeeEmail);
    expect(await fetchTeam(emma.client, biz.businessId)).toHaveLength(1); // only herself
  });

  it('revoked invitations cannot be accepted', async () => {
    const email = uniqueEmail('revoked');
    const inv = await createInvitation(owner.client, {
      businessId: biz.businessId,
      email,
      role: 'employee',
      locationId: biz.locationId,
    });
    const pending = await fetchPendingInvitations(owner.client, biz.businessId);
    expect(pending.map((p) => p.id)).toContain(inv.invitationId);

    await revokeInvitation(owner.client, inv.invitationId);
    const invitee = appClient();
    await signUp(invitee, { fullName: 'R', email, password: PASSWORD }, { locale: 'en' });
    await expectErrorKey(acceptInvitation(invitee, inv.token), 'errors.invitationRevoked');
  });

  it('outsiders cannot invite themselves into a business', async () => {
    const outsider = await register('outsider');
    await expectErrorKey(
      createInvitation(outsider.client, {
        businessId: biz.businessId,
        email: outsider.email,
        role: 'manager',
        locationId: null,
      }),
      'errors.forbidden',
    );
    // Direct table writes are refused as well.
    const { error } = await outsider.client
      .from('memberships')
      // Allowed by the generated types, refused by the database (no INSERT privilege).
      .insert({ business_id: biz.businessId, user_id: outsider.userId, role: 'owner' });
    expect(error).not.toBeNull();
  });

  it('a user can belong to several businesses and switch between them', async () => {
    const secondOwner = await register('owner-two');
    const second = await onboardBusiness(secondOwner, 'Zweiter Betrieb');

    const email = uniqueEmail('multi');
    const invA = await createInvitation(owner.client, {
      businessId: biz.businessId,
      email,
      role: 'employee',
      locationId: biz.locationId,
    });
    const invB = await createInvitation(secondOwner.client, {
      businessId: second.businessId,
      email,
      role: 'manager',
      locationId: null,
    });

    const client = appClient();
    const { session } = await signUp(
      client,
      { fullName: 'Multi', email, password: PASSWORD },
      { locale: 'en' },
    );
    const multi: Actor = { client, userId: session!.user.id, email };
    await acceptInvitation(multi.client, invA.token);
    await acceptInvitation(multi.client, invB.token);

    const memberships = await fetchMyMemberships(multi.client, multi.userId);
    expect(memberships.map((m) => [m.businessName, m.role]).sort()).toEqual([
      ['Kaffeehaus Test', 'employee'],
      ['Zweiter Betrieb', 'manager'],
    ]);
    expect(await access(multi, biz.businessId)).toMatchObject({ experience: 'employee' });
    expect(await access(multi, second.businessId)).toMatchObject({ experience: 'manager' });
  });
});
