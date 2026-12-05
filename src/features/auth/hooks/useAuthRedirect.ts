import { useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';

import { requireSupabase } from '@/shared/lib/supabase';

import { completeAuthRedirect, parseAuthRedirectUrl } from '../api/authApi';

/**
 * Completes the auth redirect that opened this screen (email confirmation or password
 * recovery link, login-email change). Supports `?token_hash=` (password reset), `?code=`
 * (PKCE) and `#access_token=` (implicit) links.
 */
export function useAuthRedirect() {
  const params = useLocalSearchParams<{
    code?: string;
    token_hash?: string;
    error_description?: string;
    message?: string;
  }>();
  const url = Linking.useLinkingURL();
  const fromUrl = url ? parseAuthRedirectUrl(url) : {};
  const code = params.code ?? fromUrl.code;
  const tokenHash = params.token_hash ?? fromUrl.token_hash;
  const accessToken = fromUrl.access_token;
  const refreshToken = fromUrl.refresh_token;
  const linkError = params.error_description ?? fromUrl.error_description;
  // A login-email change is confirmed on BOTH addresses; the first link only carries a
  // message and no session. Resolves to null in that case.
  const partialConfirmation = Boolean(params.message ?? fromUrl.message);

  return useQuery({
    queryKey: ['authRedirect', tokenHash ?? code ?? accessToken ?? 'none'],
    queryFn: async () => {
      if (linkError) throw Object.assign(new Error(linkError), { code: 'otp_expired' });
      if (!tokenHash && !code && !accessToken && partialConfirmation) return null;
      return completeAuthRedirect(requireSupabase(), {
        code,
        token_hash: tokenHash,
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}
