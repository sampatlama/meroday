import { useMutation, useQueryClient } from '@tanstack/react-query';

import { requireSupabase } from '@/shared/lib/supabase';

import { useAuthStoreReset } from './useAuthStoreReset';
import { deleteMyAccount, exportMyData } from '../api/accountApi';
import { shareTextFile } from '../domain/shareFile';

export function useExportMyData(title: string) {
  return useMutation({
    mutationFn: async () => {
      const content = await exportMyData(requireSupabase());
      await shareTextFile({ fileName: 'meroday-my-data.json', title, content });
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  const resetLocalState = useAuthStoreReset();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      deleteMyAccount(requireSupabase(), input),
    onSuccess: () => {
      queryClient.clear();
      resetLocalState();
    },
  });
}
