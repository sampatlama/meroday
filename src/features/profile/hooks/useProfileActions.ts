import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef } from 'react';

import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import type { MyProfile } from '@/features/businesses/api/businessApi';
import type { SupportedLocale } from '@/shared/constants/app';
import { useLocaleStore } from '@/shared/i18n';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';

import type { PreparedAvatar } from '../api/avatarImage';
import {
  createAvatarUrls,
  removeMyAvatar,
  setMemberDisplayName,
  updateMyDisplayName,
  updateMyLocale,
  uploadMyAvatar,
} from '../api/profileApi';

function useUserId(): string | null {
  return useSessionStore((s) => s.session?.user.id ?? null);
}

/** Own display name (owners, managers, people not yet in a business). */
export function useUpdateMyName() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: (fullName: string) => updateMyDisplayName(requireSupabase(), fullName),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId ?? 'none') }),
        queryClient.invalidateQueries({ queryKey: ['team'] }),
        queryClient.invalidateQueries({ queryKey: ['rosterMembers'] }),
      ]),
  });
}

/** Administrative rename from the team screen. */
export function useRenameMember(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { membershipId: string; fullName: string }) =>
      setMemberDisplayName(requireSupabase(), input.membershipId, input.fullName),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.team(businessId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rosterMembers(businessId) }),
      ]),
  });
}

/**
 * Changes the app language immediately and, when signed in, stores it on the profile so it
 * follows the user to other devices and is used for push messages. No approval needed.
 */
export function useSetLanguage() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const setLocale = useLocaleStore((s) => s.setLocale);
  return useMutation({
    mutationFn: async (locale: SupportedLocale) => {
      setLocale(locale);
      if (!userId) return;
      queryClient.setQueryData<MyProfile>(queryKeys.profile(userId), (old) =>
        old ? { ...old, preferredLocale: locale } : old,
      );
      await updateMyLocale(requireSupabase(), userId, locale);
    },
  });
}

/** Applies the language stored on the profile once per signed-in user. */
export function useProfileLocaleSync() {
  const profile = useMyProfile();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const appliedFor = useRef<string | null>(null);
  useEffect(() => {
    const data = profile.data;
    if (!data || appliedFor.current === data.id) return;
    appliedFor.current = data.id;
    setLocale(data.preferredLocale);
  }, [profile.data, setLocale]);
}

/** Signed URLs for profile pictures, refreshed well before they expire. */
export function useAvatarUrls(paths: readonly (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => Boolean(p)))].sort();
  return useQuery({
    queryKey: ['avatarUrls', list] as const,
    queryFn: () => createAvatarUrls(requireSupabase(), list),
    enabled: list.length > 0,
    staleTime: 45 * 60_000,
    gcTime: 55 * 60_000,
  });
}

export function useAvatarUrl(path: string | null | undefined): string | null {
  const urls = useAvatarUrls([path]);
  return path ? (urls.data?.[path] ?? null) : null;
}

function useInvalidateAvatars() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId ?? 'none') }),
      queryClient.invalidateQueries({ queryKey: ['team'] }),
    ]);
}

export function useUploadAvatar() {
  const userId = useUserId();
  const invalidate = useInvalidateAvatars();
  return useMutation({
    mutationFn: (image: PreparedAvatar) =>
      uploadMyAvatar(requireSupabase(), {
        userId: userId ?? '',
        fileId: randomUUID(),
        bytes: image.bytes,
        mimeType: image.mimeType,
      }),
    onSuccess: invalidate,
  });
}

export function useRemoveAvatar() {
  const invalidate = useInvalidateAvatars();
  return useMutation({
    mutationFn: () => removeMyAvatar(requireSupabase()),
    onSuccess: invalidate,
  });
}
