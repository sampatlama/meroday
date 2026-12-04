import { z } from 'zod';

import type { AppSupabaseClient } from '@/shared/lib/supabase';

import type { TeamMember } from '../domain/teamStatus';

/**
 * Live Team data access. `get_team_status` is a SECURITY DEFINER RPC that checks active
 * membership of the business in the database and returns only display fields (name, role,
 * picture) plus each member's current/next released shift. Employees cannot read colleagues'
 * shifts directly under RLS; this narrow view is the only way they see team status.
 */

const breakSchema = z.object({ starts_at: z.string(), ends_at: z.string() });
const shiftSchema = z.object({
  id: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  location_name: z.string(),
  breaks: z.array(breakSchema),
});
const responseSchema = z.object({
  timezone: z.string(),
  server_now: z.string(),
  members: z.array(
    z.object({
      membership_id: z.string(),
      full_name: z.string().nullable(),
      role: z.enum(['owner', 'manager', 'employee']),
      avatar_path: z.string().nullable(),
      shifts: z.array(shiftSchema),
    }),
  ),
});

export interface TeamStatusSnapshot {
  timeZone: string;
  /** Server clock when the snapshot was taken; used to correct a wrong device clock. */
  serverNow: string;
  members: TeamMember[];
}

export async function fetchTeamStatus(
  client: AppSupabaseClient,
  businessId: string,
): Promise<TeamStatusSnapshot> {
  const { data, error } = await client.rpc('get_team_status', { p_business_id: businessId });
  if (error) throw error;
  const parsed = responseSchema.parse(data);
  return {
    timeZone: parsed.timezone,
    serverNow: parsed.server_now,
    members: parsed.members.map((m) => ({
      membershipId: m.membership_id,
      fullName: m.full_name,
      role: m.role,
      avatarPath: m.avatar_path,
      shifts: m.shifts.map((s) => ({
        id: s.id,
        startsAt: s.starts_at,
        endsAt: s.ends_at,
        locationName: s.location_name,
        breaks: s.breaks.map((b) => ({ startsAt: b.starts_at, endsAt: b.ends_at })),
      })),
    })),
  };
}

/** Private Realtime topic; the database lets only active members of the business subscribe. */
export const teamStatusTopic = (businessId: string) => `team-status:${businessId}`;
export const TEAM_CHANGED_EVENT = 'team_changed';
