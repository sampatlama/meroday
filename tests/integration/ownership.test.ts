/**
 * Ownership transfer ("make owner") against the local Supabase stack, with real Auth.
 */
import { deleteMyAccount } from '@/features/account/api/accountApi';
import { signUp } from '@/features/auth/api/authApi';
import { createBusiness, createLocation } from '@/features/businesses/api/businessApi';
import { fetchTeam, makeOwner } from '@/features/employees/api/teamApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { PASSWORD, appClient, uniqueEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  email: string;
  membershipId?: string;
}

async function register(label: string, email = uniqueEmail(label)): Promise<Actor> {
  const client = appClient();
  await signUp(client, { fullName: label, email, password: PASSWORD }, { locale: 'en' });
  return { client, email };
}

async function invite(
  owner: Actor,
  businessId: string,
  label: string,
  role: 'manager' | 'employee',
  locationId: string | null,
): Promise<Actor> {
  const email = uniqueEmail(label);
  const invitation = await createInvitation(owner.client, { businessId, email, role, locationId });
  const actor = await register(label, email);
  actor.membershipId = await acceptInvitation(actor.client, invitation.token);
  return actor;
}

describe('ownership transfer', () => {
  let owner: Actor;
  let manager: Actor;
  let employee: Actor;
  let businessId: string;

  beforeAll(async () => {
    owner = await register('own-owner');
    businessId = await createBusiness(owner.client, {
      name: 'Ownership Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Ring 1',
      postalCode: '1010',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    const location = await createLocation(owner.client, businessId, { name: 'HQ', address: '' });
    manager = await invite(owner, businessId, 'own-manager', 'manager', null);
    employee = await invite(owner, businessId, 'own-employee', 'employee', location.id);
  });

  it('refuses a manager and an employee', async () => {
    await expect(makeOwner(manager.client, employee.membershipId!)).rejects.toBeDefined();
    await expect(makeOwner(employee.client, employee.membershipId!)).rejects.toBeDefined();
    const team = await fetchTeam(owner.client, businessId);
    expect(team.find((m) => m.membershipId === employee.membershipId)?.role).toBe('employee');
  });

  it('lets an owner make a member a co-owner, after which the first owner can delete their account', async () => {
    await makeOwner(owner.client, manager.membershipId!);
    const team = await fetchTeam(manager.client, businessId);
    expect(team.filter((m) => m.role === 'owner')).toHaveLength(2);

    await deleteMyAccount(owner.client, { email: owner.email, password: PASSWORD });
    const { data } = await manager.client.from('businesses').select('id').eq('id', businessId);
    expect(data).toHaveLength(1);
  });
});
