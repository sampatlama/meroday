import type { MembershipRole } from '@/features/businesses/domain/access';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

export interface TeamMember {
  membershipId: string;
  userId: string;
  role: MembershipRole;
  fullName: string;
  email: string | null;
  locationName: string | null;
}

/** Active members of a business. RLS returns this list only to owners and managers. */
export async function fetchTeam(
  client: AppSupabaseClient,
  businessId: string,
): Promise<TeamMember[]> {
  const { data, error } = await client
    .from('memberships')
    .select('id, user_id, role, profile:profiles!inner(full_name, email), location:locations(name)')
    .eq('business_id', businessId)
    .eq('status', 'active');
  if (error) throw error;
  const order: Record<MembershipRole, number> = { owner: 0, manager: 1, employee: 2 };
  return (data ?? [])
    .map((m) => ({
      membershipId: m.id,
      userId: m.user_id,
      role: m.role,
      fullName: m.profile.full_name || m.profile.email || '—',
      email: m.profile.email,
      locationName: m.location?.name ?? null,
    }))
    .sort((a, b) => order[a.role] - order[b.role] || a.fullName.localeCompare(b.fullName));
}
