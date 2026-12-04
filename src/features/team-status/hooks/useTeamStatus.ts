import type { RealtimeChannel } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { APP_TIMEZONE } from '@/shared/constants/app';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase, supabase } from '@/shared/lib/supabase';

import { fetchTeamStatus, TEAM_CHANGED_EVENT, teamStatusTopic } from '../api/teamStatusApi';
import { buildTeamOverview, nextStatusChange } from '../domain/teamStatus';

/** Fallback refresh while the screen is visible, in case a Realtime message was missed. */
const FALLBACK_REFRESH_MS = 5 * 60_000;
/** The clock is re-read at least this often, so a missed timer never leaves a stale status. */
const MAX_TICK_MS = 60_000;
/** Several writes in one save (shift + breaks) arrive as separate messages: refetch once. */
const REFRESH_DEBOUNCE_MS = 400;

export type LiveConnection = 'connecting' | 'live' | 'offline';

/**
 * Live Team status for the active business.
 *
 * Status is computed on the device from the latest snapshot and the clock, so it changes
 * exactly when a shift (or break) starts or ends even if nothing is written to the database.
 * While the screen is focused:
 * - a timer fires at the next shift/break boundary (at the latest every minute), then refetches;
 * - a private Realtime channel signals shift, schedule and membership changes → refetch;
 * - returning to the app, and reconnecting after a network interruption → refetch;
 * - a slow interval refetch is the safety net.
 */
export function useTeamStatus({ live = true }: { live?: boolean } = {}) {
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const active = live && focused && Boolean(businessId);
  const queryKey = queryKeys.teamStatus(businessId);

  const query = useQuery({
    queryKey,
    queryFn: () => fetchTeamStatus(requireSupabase(), businessId),
    enabled: Boolean(businessId),
    refetchInterval: active ? FALLBACK_REFRESH_MS : false,
  });

  // Device time; corrected by the server's clock below so a wrong phone clock cannot
  // show someone as working at the wrong time.
  const [deviceNow, setDeviceNow] = useState(() => new Date());
  const [connection, setConnection] = useState<LiveConnection>('connecting');
  const offsetMs = query.data ? Date.parse(query.data.serverNow) - query.dataUpdatedAt : 0;
  const now = new Date(deviceNow.getTime() + offsetMs);
  const timeZone = query.data?.timeZone ?? membership?.timezone ?? APP_TIMEZONE;
  const members = query.data?.members;

  // Time boundaries: re-evaluate when the next shift or break starts or ends.
  useEffect(() => {
    if (!active || !members) return;
    const current = new Date(Date.now() + offsetMs);
    const boundary = nextStatusChange(members, current, timeZone);
    const untilBoundary = boundary ? boundary.getTime() - current.getTime() + 250 : MAX_TICK_MS;
    const id = setTimeout(
      () => {
        setDeviceNow(new Date());
        if (boundary && Date.now() + offsetMs >= boundary.getTime()) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.teamStatus(businessId) });
        }
      },
      Math.max(1_000, Math.min(untilBoundary, MAX_TICK_MS)),
    );
    return () => clearTimeout(id);
  }, [active, members, timeZone, offsetMs, deviceNow, queryClient, businessId]);

  // Realtime change signal (content-free; the data always comes from the RPC).
  useEffect(() => {
    // Without a configured client the root layout shows a configuration error instead.
    const client = supabase;
    if (!active || !client) return;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.teamStatus(businessId) });
      }, REFRESH_DEBOUNCE_MS);
    };

    void client.realtime
      .setAuth()
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        setConnection('connecting');
        channel = client
          .channel(teamStatusTopic(businessId), { config: { private: true } })
          .on('broadcast', { event: TEAM_CHANGED_EVENT }, refresh)
          .subscribe((status) => {
            if (cancelled) return;
            if (status === 'SUBSCRIBED') {
              setConnection('live');
              // Catch up on anything missed while not subscribed (first join, reconnect).
              refresh();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              setConnection('offline');
            }
          });
      });

    return () => {
      cancelled = true;
      clearTimeout(debounce);
      if (channel) void client.removeChannel(channel);
    };
  }, [active, businessId, queryClient]);

  // Back in the foreground (native) or tab visible again (web): fresh clock and data.
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setDeviceNow(new Date());
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamStatus(businessId) });
    });
    return () => sub.remove();
  }, [active, businessId, queryClient]);

  const overview = members ? buildTeamOverview(members, now, timeZone) : undefined;

  return {
    query,
    overview,
    now,
    timeZone,
    /** Realtime state, only meaningful while `live` and focused. */
    connection: active ? connection : ('offline' as LiveConnection),
  };
}
