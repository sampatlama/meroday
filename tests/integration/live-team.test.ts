/**
 * Live Team end-to-end against the local Supabase stack (with Realtime running):
 * the get_team_status read model as each role, tenant isolation, and the private
 * Realtime change signal.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';

import { signUp } from '@/features/auth/api/authApi';
import { createBusiness, createLocation } from '@/features/businesses/api/businessApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import {
  createSchedule,
  publishSchedule,
  saveShift,
  setShiftStatus,
} from '@/features/scheduling/api/scheduleApi';
import { buildShiftTimes } from '@/features/scheduling/domain/shiftTimes';
import {
  fetchTeamStatus,
  TEAM_CHANGED_EVENT,
  teamStatusTopic,
} from '@/features/team-status/api/teamStatusApi';
import { buildTeamOverview } from '@/features/team-status/domain/teamStatus';
import type { AppSupabaseClient } from '@/shared/lib/supabase';
import { addDays, startOfWeek, todayKey, weekDays } from '@/shared/utils/datetime';

import { PASSWORD, appClient, expectErrorKey, uniqueEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  userId: string;
}

async function register(
  label: string,
  email = uniqueEmail(label.toLowerCase().replace(/\s+/g, '-')),
): Promise<Actor> {
  const client = appClient();
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'en' },
  );
  return { client, userId: session!.user.id };
}

async function newBusiness(owner: Actor, name: string) {
  const businessId = await createBusiness(owner.client, {
    name,
    industry: 'hospitality',
    streetAddress: 'Ring 1',
    postalCode: '9500',
    city: 'Villach',
    countryCode: 'AT',
    timezone: 'Europe/Vienna',
  });
  const locationId = (
    await createLocation(owner.client, businessId, { name: 'Villach', address: '' })
  ).id;
  return { businessId, locationId };
}

async function join(owner: Actor, businessId: string, locationId: string, label: string) {
  const email = uniqueEmail(label.toLowerCase().replace(/\s+/g, '-'));
  const inv = await createInvitation(owner.client, {
    businessId,
    email,
    role: 'employee',
    locationId,
  });
  const actor = await register(label, email);
  const membershipId = await acceptInvitation(actor.client, inv.token);
  return { ...actor, membershipId };
}

/** Subscribes like the app does and resolves with the channel once joined (or rejects). */
async function subscribe(client: AppSupabaseClient, businessId: string, onChange: () => void) {
  await client.realtime.setAuth();
  return new Promise<RealtimeChannel>((resolve, reject) => {
    const channel = client
      .channel(teamStatusTopic(businessId), { config: { private: true } })
      .on('broadcast', { event: TEAM_CHANGED_EVENT }, onChange)
      .subscribe((status, err) => {
        if (status === 'SUBSCRIBED') resolve(channel);
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(err ?? new Error(status));
      });
  });
}

function waitFor(check: () => boolean, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() > deadline) return reject(new Error('timed out'));
      setTimeout(tick, 100);
    };
    tick();
  });
}

describe('Live Team', () => {
  const weekStart = addDays(startOfWeek(todayKey()), 7);
  const [mon, tue] = weekDays(weekStart) as [string, string];

  let owner: Actor;
  let anna: Actor & { membershipId: string };
  let ben: Actor & { membershipId: string };
  let otherOwner: Actor;
  let businessId: string;
  let locationId: string;
  let otherBusinessId: string;
  let scheduleId: string;

  beforeAll(async () => {
    owner = await register('Live Owner');
    ({ businessId, locationId } = await newBusiness(owner, 'Live Team Test GmbH'));
    anna = await join(owner, businessId, locationId, 'Anna Live');
    ben = await join(owner, businessId, locationId, 'Ben Live');
    otherOwner = await register('Other Owner');
    ({ businessId: otherBusinessId } = await newBusiness(otherOwner, 'Other GmbH'));

    scheduleId = (await createSchedule(owner.client, businessId, locationId, weekStart)).id;
    const t = buildShiftTimes(mon, '08:00', '16:00');
    if (!t.ok) throw new Error(t.error);
    await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId: ben.membershipId,
      positionId: null,
      startsAt: t.startsAt,
      endsAt: t.endsAt,
      notes: 'private note',
      breaks: [],
    });
  });

  afterAll(async () => {
    // Includes the refused subscription, which would otherwise keep retrying.
    for (const actor of [owner, anna, ben, otherOwner]) {
      await actor?.client.removeAllChannels();
      actor?.client.realtime.disconnect();
    }
  });

  it('draft shifts are not visible; published ones are, to every role', async () => {
    const before = await fetchTeamStatus(anna.client, businessId);
    expect(before.members.find((m) => m.membershipId === ben.membershipId)?.shifts).toEqual([]);

    await publishSchedule(owner.client, scheduleId);

    for (const actor of [owner, anna, ben]) {
      const snapshot = await fetchTeamStatus(actor.client, businessId);
      expect(snapshot.timeZone).toBe('Europe/Vienna');
      expect(snapshot.members).toHaveLength(3);
      const benEntry = snapshot.members.find((m) => m.membershipId === ben.membershipId)!;
      expect(benEntry.fullName).toBe('Ben Live');
      expect(benEntry.shifts).toHaveLength(1);
      // Only display fields: no notes, emails or contact details anywhere in the payload.
      expect(JSON.stringify(snapshot)).not.toMatch(/private note|@example\.test/);
      const overview = buildTeamOverview(snapshot.members, new Date(), snapshot.timeZone);
      expect(overview.off.find((m) => m.membershipId === ben.membershipId)?.nextShift).toBeTruthy();
    }
  });

  it('another business cannot read the team', async () => {
    await expectErrorKey(fetchTeamStatus(otherOwner.client, businessId), 'errors.forbidden');
  });

  it('signals shift changes to subscribed members of the business only', async () => {
    let annaSignals = 0;
    await subscribe(anna.client, businessId, () => (annaSignals += 1));

    let otherSignals = 0;
    await subscribe(otherOwner.client, otherBusinessId, () => (otherSignals += 1));

    const t = buildShiftTimes(tue, '10:00', '14:00');
    if (!t.ok) throw new Error(t.error);
    const shiftId = await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId: anna.membershipId,
      positionId: null,
      startsAt: t.startsAt,
      endsAt: t.endsAt,
      notes: '',
      breaks: [],
    });
    await waitFor(() => annaSignals > 0);

    const seen = annaSignals;
    await setShiftStatus(owner.client, shiftId, 'cancelled');
    await waitFor(() => annaSignals > seen);

    const snapshot = await fetchTeamStatus(anna.client, businessId);
    expect(snapshot.members.find((m) => m.membershipId === anna.membershipId)?.shifts).toEqual([]);
    expect(otherSignals).toBe(0);
  });

  it('refuses a subscription to another business topic', async () => {
    await expect(subscribe(otherOwner.client, businessId, () => undefined)).rejects.toBeDefined();
  });
});
