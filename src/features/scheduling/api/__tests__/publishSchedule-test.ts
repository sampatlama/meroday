import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { publishSchedule } from '../scheduleApi';

function fakeClient(opts: {
  rpc: { data: unknown; error: unknown };
  current?: { status: string; published_at: string | null } | null;
}): AppSupabaseClient {
  return {
    rpc: async () => opts.rpc,
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: opts.current ?? null }) }),
      }),
    }),
  } as unknown as AppSupabaseClient;
}

describe('publishSchedule', () => {
  it('returns the publish time on success', async () => {
    const client = fakeClient({ rpc: { data: '2026-12-01T10:00:00Z', error: null } });
    await expect(publishSchedule(client, 's1')).resolves.toBe('2026-12-01T10:00:00Z');
  });

  it('treats an already published schedule as success (lost response, retry)', async () => {
    const client = fakeClient({
      rpc: {
        data: null,
        error: { code: '23514', message: 'only draft schedules can be published' },
      },
      current: { status: 'published', published_at: '2026-12-01T10:00:00Z' },
    });
    await expect(publishSchedule(client, 's1')).resolves.toBe('2026-12-01T10:00:00Z');
  });

  it('rethrows the original error when the schedule is still a draft', async () => {
    const error = { code: '42501', message: 'schedule not found' };
    const client = fakeClient({
      rpc: { data: null, error },
      current: { status: 'draft', published_at: null },
    });
    await expect(publishSchedule(client, 's1')).rejects.toBe(error);
  });

  it('rethrows the original error when the schedule cannot be re-read (offline)', async () => {
    const error = { message: 'Network request failed' };
    const client = fakeClient({ rpc: { data: null, error }, current: null });
    await expect(publishSchedule(client, 's1')).rejects.toBe(error);
  });
});
