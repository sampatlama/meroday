/**
 * Profile & account settings against the local Supabase stack (real Auth, PostgREST and
 * Storage), acting exactly like the app with the publishable key: name lock and direct-API
 * bypass attempts, administrative renames, profile pictures, email change, sessions.
 */
import { requestEmailChange, signIn, signOutSessions, signUp } from '@/features/auth/api/authApi';
import {
  createBusiness,
  createLocation,
  fetchMyProfile,
} from '@/features/businesses/api/businessApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import {
  createAvatarUrls,
  removeMyAvatar,
  setMemberDisplayName,
  updateMyDisplayName,
  updateMyLocale,
  uploadMyAvatar,
} from '@/features/profile/api/profileApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { PASSWORD, appClient, expectErrorKey, uniqueEmail, waitForEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  email: string;
  userId: string;
  membershipId?: string;
}

async function register(label: string, email = uniqueEmail(label)): Promise<Actor> {
  const client = appClient();
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'en' },
  );
  return { client, email, userId: session!.user.id };
}

async function invite(
  owner: Actor,
  businessId: string,
  label: string,
  role: 'manager' | 'employee',
  locationId: string | null,
  chosenName?: string,
): Promise<Actor> {
  const email = uniqueEmail(label);
  const invitation = await createInvitation(owner.client, { businessId, email, role, locationId });
  const actor = await register(label, email);
  actor.membershipId = await acceptInvitation(actor.client, invitation.token, chosenName);
  return actor;
}

// A tiny valid JPEG is not needed: the bucket checks the declared type and size.
const jpeg = (size = 1024) => new Uint8Array(size).fill(0xff);

describe('profile & account settings', () => {
  let owner: Actor;
  let manager1: Actor;
  let manager2: Actor;
  let employee1: Actor;
  let employee2: Actor;
  let otherOwner: Actor;
  let otherEmployee: Actor;
  let businessId: string;

  beforeAll(async () => {
    owner = await register('pf-owner');
    businessId = await createBusiness(owner.client, {
      name: 'Profile Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Ring 1',
      postalCode: '1010',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    const loc1 = await createLocation(owner.client, businessId, { name: 'One', address: '' });
    const loc2 = await createLocation(owner.client, businessId, { name: 'Two', address: '' });
    manager1 = await invite(owner, businessId, 'pf-manager1', 'manager', loc1.id);
    manager2 = await invite(owner, businessId, 'pf-manager2', 'manager', null);
    employee1 = await invite(owner, businessId, 'pf-employee1', 'employee', loc1.id, 'Eva Chosen');
    employee2 = await invite(owner, businessId, 'pf-employee2', 'employee', loc2.id);

    otherOwner = await register('pf-other-owner');
    const otherBusiness = await createBusiness(otherOwner.client, {
      name: 'Other GmbH',
      industry: 'retail',
      streetAddress: 'Platz 2',
      postalCode: '9500',
      city: 'Villach',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    const otherLoc = await createLocation(otherOwner.client, otherBusiness, {
      name: 'Shop',
      address: '',
    });
    otherEmployee = await invite(
      otherOwner,
      otherBusiness,
      'pf-other-emp',
      'employee',
      otherLoc.id,
    );
  });

  const nameOf = async (actor: Actor) =>
    (await fetchMyProfile(actor.client, actor.userId)).fullName;

  describe('display names', () => {
    it('keeps the name the employee chose during invitation acceptance', async () => {
      expect(await nameOf(employee1)).toBe('Eva Chosen');
    });

    it('does not let an employee rename themselves, through the RPC or the REST API', async () => {
      await expectErrorKey(updateMyDisplayName(employee1.client, 'Hacked'), 'errors.nameLocked');
      const direct = await employee1.client
        .from('profiles')
        .update({ full_name: 'Hacked' } as never)
        .eq('id', employee1.userId);
      expect(direct.error?.code).toBe('42501');
      // Auth metadata changes never reach the profile.
      await employee1.client.auth.updateUser({ data: { full_name: 'Hacked' } });
      expect(await nameOf(employee1)).toBe('Eva Chosen');
    });

    it('lets employees change their own language', async () => {
      await updateMyLocale(employee1.client, employee1.userId, 'de');
      expect((await fetchMyProfile(employee1.client, employee1.userId)).preferredLocale).toBe('de');
    });

    it('lets owners and managers change their own name', async () => {
      await updateMyDisplayName(owner.client, 'Olga Owner');
      await updateMyDisplayName(manager1.client, 'Max Manager');
      expect(await nameOf(owner)).toBe('Olga Owner');
      expect(await nameOf(manager1)).toBe('Max Manager');
    });

    it('owner renames managers and employees, keeping ids and memberships', async () => {
      await setMemberDisplayName(owner.client, manager2.membershipId!, 'Mona Manager');
      await setMemberDisplayName(owner.client, employee2.membershipId!, 'Emil Employee');
      expect(await nameOf(manager2)).toBe('Mona Manager');
      expect(await nameOf(employee2)).toBe('Emil Employee');
      const { data } = await employee2.client
        .from('memberships')
        .select('id, user_id, business_id, role, status')
        .eq('user_id', employee2.userId)
        .single();
      expect(data).toMatchObject({
        id: employee2.membershipId,
        user_id: employee2.userId,
        business_id: businessId,
        role: 'employee',
        status: 'active',
      });
    });

    it('manager renames employees in scope only, never owners or managers', async () => {
      await setMemberDisplayName(manager1.client, employee1.membershipId!, 'Eva Korrekt');
      expect(await nameOf(employee1)).toBe('Eva Korrekt');
      const ownerMembership = (
        await owner.client.from('memberships').select('id').eq('user_id', owner.userId).single()
      ).data!.id;
      for (const target of [employee2.membershipId!, manager2.membershipId!, ownerMembership]) {
        await expectErrorKey(
          setMemberDisplayName(manager1.client, target, 'Hacked'),
          'errors.forbidden',
        );
      }
    });

    it('prevents cross-business renames', async () => {
      await expectErrorKey(
        setMemberDisplayName(otherOwner.client, employee1.membershipId!, 'Hacked'),
        'errors.forbidden',
      );
      await expectErrorKey(
        setMemberDisplayName(owner.client, otherEmployee.membershipId!, 'Hacked'),
        'errors.forbidden',
      );
    });
  });

  describe('profile pictures', () => {
    it('uploads, replaces and removes the own picture', async () => {
      const first = await uploadMyAvatar(employee1.client, {
        userId: employee1.userId,
        fileId: crypto.randomUUID(),
        bytes: jpeg(),
        mimeType: 'image/jpeg',
      });
      expect((await fetchMyProfile(employee1.client, employee1.userId)).avatarPath).toBe(first);

      const second = await uploadMyAvatar(employee1.client, {
        userId: employee1.userId,
        fileId: crypto.randomUUID(),
        bytes: jpeg(),
        mimeType: 'image/webp',
      });
      expect((await fetchMyProfile(employee1.client, employee1.userId)).avatarPath).toBe(second);
      const { data: files } = await employee1.client.storage.from('avatars').list(employee1.userId);
      expect(files?.map((f) => `${employee1.userId}/${f.name}`)).toEqual([second]);

      // Colleague (manager in scope) can view; another business cannot.
      expect(Object.keys(await createAvatarUrls(manager1.client, [second]))).toEqual([second]);
      expect(await createAvatarUrls(otherOwner.client, [second]).catch(() => ({}))).toEqual({});

      await removeMyAvatar(employee1.client);
      expect((await fetchMyProfile(employee1.client, employee1.userId)).avatarPath).toBeNull();
      const { data: after } = await employee1.client.storage.from('avatars').list(employee1.userId);
      expect(after ?? []).toHaveLength(0);
    });

    it('rejects pictures over 2 MB and unsupported types', async () => {
      await expectErrorKey(
        uploadMyAvatar(employee2.client, {
          userId: employee2.userId,
          fileId: crypto.randomUUID(),
          bytes: jpeg(2 * 1024 * 1024 + 1),
          mimeType: 'image/jpeg',
        }),
        'errors.avatarTooLarge',
      );
      const gif = await employee2.client.storage
        .from('avatars')
        .upload(`${employee2.userId}/${crypto.randomUUID()}.jpg`, jpeg(), {
          contentType: 'image/gif',
        });
      expect(gif.error).not.toBeNull();
    });

    it("does not let anyone change another person's picture", async () => {
      const path = await uploadMyAvatar(employee2.client, {
        userId: employee2.userId,
        fileId: crypto.randomUUID(),
        bytes: jpeg(),
        mimeType: 'image/png',
      });
      // Upload into someone else's folder.
      const foreign = await employee1.client.storage
        .from('avatars')
        .upload(`${employee2.userId}/${crypto.randomUUID()}.jpg`, jpeg(), {
          contentType: 'image/jpeg',
        });
      expect(foreign.error).not.toBeNull();
      // Delete someone else's file: silently nothing.
      await owner.client.storage.from('avatars').remove([path]);
      // Point one's own profile at someone else's file.
      const steal = await employee1.client.rpc('set_my_avatar', { p_path: path });
      expect(steal.error).not.toBeNull();
      // Write avatar_path directly.
      const direct = await employee1.client
        .from('profiles')
        .update({ avatar_path: path } as never)
        .eq('id', employee1.userId);
      expect(direct.error?.code).toBe('42501');
      expect((await fetchMyProfile(employee2.client, employee2.userId)).avatarPath).toBe(path);
      expect(Object.keys(await createAvatarUrls(employee2.client, [path]))).toEqual([path]);
    });
  });

  describe('account security', () => {
    it('changes the login email only after verification', async () => {
      const actor = await register('pf-email');
      const newEmail = uniqueEmail('pf-email-new');
      await expectErrorKey(
        requestEmailChange(actor.client, {
          currentEmail: actor.email,
          newEmail: actor.email.toUpperCase(),
          redirectTo: 'meroday://auth-callback',
        }),
        'errors.sameEmail',
      );
      await requestEmailChange(actor.client, {
        currentEmail: actor.email,
        newEmail,
        redirectTo: 'meroday://auth-callback',
      });
      expect(await waitForEmail(newEmail)).toMatch(/verify|confirm/i);
      const { data } = await actor.client.auth.getUser();
      expect(data.user?.email).toBe(actor.email);
      expect(data.user?.new_email).toBe(newEmail);
      expect((await fetchMyProfile(actor.client, actor.userId)).email).toBe(actor.email);
    });

    it('signs out other devices but keeps this one', async () => {
      const actor = await register('pf-sessions');
      const otherDevice = appClient();
      await signIn(otherDevice, { email: actor.email, password: PASSWORD });
      await signOutSessions(actor.client, 'others');
      const { error: refreshError } = await otherDevice.auth.refreshSession();
      expect(refreshError).not.toBeNull();
      const { error: stillHere } = await actor.client.auth.refreshSession();
      expect(stillHere).toBeNull();
    });
  });
});
