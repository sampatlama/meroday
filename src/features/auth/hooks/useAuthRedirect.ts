import { useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';

import { requireSupabase } from '@/shared/lib/supabase';

import { completeAuthRedirect, parseAuthRedirectUrl } from '../api/authApi';

/**
 * Completes the auth redirect that opened this screen (email confirmation or password
 * recovery link). Supports `?code=` (PKCE) and `#access_token=` (implicit) links.
 */
export function useAuthRedirect() {
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const url = Linking.useLinkingURL();
  const fromUrl = url ? parseAuthRedirectUrl(url) : {};
  const code = params.code ?? fromUrl.code;
  const accessToken = fromUrl.access_token;
  const refreshToken = fromUrl.refresh_token;
  const linkError = params.error_description ?? fromUrl.error_description;

  return useQuery({
    queryKey: ['authRedirect', code ?? accessToken ?? 'none'],
    queryFn: async () => {
      if (linkError) throw Object.assign(new Error(linkError), { code: 'otp_expired' });
      return completeAuthRedirect(requireSupabase(), {
        code,
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}
