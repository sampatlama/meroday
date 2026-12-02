/**
 * Account export and deletion against the local Supabase stack, with real Auth.
 */
import { signIn, signUp } from '@/features/auth/api/authApi';
import { deleteMyAccount, exportMyData } from '@/features/account/api/accountApi';
import { createBusiness, createLocation } from '@/features/businesses/api/businessApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import { createSchedule, saveShift } from '@/features/scheduling/api/scheduleApi';
import { buildShiftTimes } from '@/features/scheduling/domain/shiftTimes';
import type { AppSupabaseClient } from '@/shared/lib/supabase';
import { addDays, startOfWeek, todayKey } from '@/shared/utils/datetime';

import { PASSWORD, appClient, expectErrorKey, uniqueEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  userId: string;
  email: string;
}

async function register(label: string, email = uniqueEmail(label)): Promise<Actor> {
  const client = appClient();
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'en' },
  );
  return { client, userId: session!.user.id, email };
}

describe('account export and deletion', () => {
  const weekStart = addDays(startOfWeek(todayKey()), 7);
  let owner: Actor;
  let employee: Actor;
  let businessId: string;
  let shiftId: string;
  let scheduleId: string;

  beforeAll(async () => {
    owner = await register('acct-owner');
    businessId = await createBusiness(owner.client, {
      name: 'Account Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Ring 1',
      postalCode: '1010',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    const location = await createLocation(owner.client, businessId, { name: 'HQ', address: '' });
    const email = uniqueEmail('acct-employee');
    const invitation = await createInvitation(owner.client, {
      businessId,
      email,
      role: 'employee',
      locationId: location.id,
    });
    employee = await register('Acct Employee', email);
    const membershipId = await acceptInvitation(employee.client, invitation.token);

    scheduleId = (await createSchedule(owner.client, businessId, location.id, weekStart)).id;
    const t = buildShiftTimes(weekStart, '08:00', '16:00');
    if (!t.ok) throw new Error(t.error);
    shiftId = await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId,
      positionId: null,
      startsAt: t.startsAt,
      endsAt: t.endsAt,
      notes: '',
      breaks: [],
    });
  });

  it("exports the caller's own data as JSON, without push tokens or colleagues", async () => {
    const json = JSON.parse(await exportMyData(employee.client));
    expect(json.account.email).toBe(employee.email);
    expect(json.memberships).toHaveLength(1);
    expect(json.memberships[0]).toMatchObject({ role: 'employee', business: 'Account Test GmbH' });
    expect(JSON.stringify(json)).not.toContain(owner.email);
  });

  it('refuses a wrong password and keeps the account', async () => {
    await expectErrorKey(
      deleteMyAccount(employee.client, { email: employee.email, password: 'not-the-password' }),
      'errors.invalidCredentials',
    );
    const { data } = await employee.client.from('profiles').select('id').eq('id', employee.userId);
    expect(data).toHaveLength(1);
  });

  it('protects the only owner of a business', async () => {
    await expectErrorKey(
      deleteMyAccount(owner.client, { email: owner.email, password: PASSWORD }),
      'errors.soleOwner',
    );
    const { data } = await owner.client.from('businesses').select('id').eq('id', businessId);
    expect(data).toHaveLength(1);
  });

  it('deletes an employee: cannot sign in again, shift stays as an open shift', async () => {
    await deleteMyAccount(employee.client, { email: employee.email, password: PASSWORD });

    await expect(
      signIn(appClient(), { email: employee.email, password: PASSWORD }),
    ).rejects.toBeDefined();

    const { data: shift } = await owner.client
      .from('shifts')
      .select('id, membership_id')
      .eq('id', shiftId)
      .single();
    expect(shift).toEqual({ id: shiftId, membership_id: null });

    const { data: members } = await owner.client
      .from('memberships')
      .select('id')
      .eq('user_id', employee.userId);
    expect(members).toHaveLength(0);
  });
});
