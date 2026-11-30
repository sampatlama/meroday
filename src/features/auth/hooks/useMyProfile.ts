import { useQuery } from '@tanstack/react-query';

import { fetchMyProfile } from '@/features/businesses/api/businessApi';
import { queryKeys } from '@/shared/lib/queryClient';
import { supabase } from '@/shared/lib/supabase';

import { useSessionStore } from '../store/sessionStore';

export function useMyProfile() {
  const userId = useSessionStore((s) => s.session?.user.id ?? null);
  return useQuery({
    queryKey: queryKeys.profile(userId ?? 'none'),
    queryFn: () => fetchMyProfile(supabase!, userId!),
    enabled: Boolean(supabase && userId),
  });
}

/** First name for greetings; falls back to the email's local part. */
export function firstNameOf(
  fullName: string | undefined,
  email: string | null | undefined,
): string {
  const first = fullName?.trim().split(/\s+/)[0];
  if (first) return first;
  return email?.split('@')[0] ?? '';
}
