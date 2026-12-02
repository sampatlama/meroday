import type { AppSupabaseClient } from '@/shared/lib/supabase';

import type { MembershipRole, MembershipSummary } from '../domain/access';
import type { CreateBusinessInput, LocationInput } from '../domain/schemas';

/** Active memberships of the signed-in user (RLS guarantees they are really theirs). */
export async function fetchMyMemberships(
  client: AppSupabaseClient,
  userId: string,
): Promise<MembershipSummary[]> {
  const { data, error } = await client
    .from('memberships')
    .select(
      'id, role, location_id, business:businesses!inner(id, name, timezone), location:locations(id, name)',
    )
    .eq('user_id', userId)
    .eq('status', 'active');
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    role: row.role as MembershipRole,
    businessId: row.business.id,
    businessName: row.business.name,
    timezone: row.business.timezone,
    locationId: row.location_id,
    locationName: row.location?.name ?? null,
  }));
}

export interface LocationRow {
  id: string;
  businessId: string;
  name: string;
  address: string | null;
}

export async function fetchLocations(
  client: AppSupabaseClient,
  businessIds: readonly string[],
): Promise<LocationRow[]> {
  if (businessIds.length === 0) return [];
  const { data, error } = await client
    .from('locations')
    .select('id, business_id, name, address')
    .in('business_id', [...businessIds])
    .order('name');
  if (error) throw error;
  return (data ?? []).map((l) => ({
    id: l.id,
    businessId: l.business_id,
    name: l.name,
    address: l.address,
  }));
}

/** Creates the business and makes the caller its owner (atomic, server-side). */
export async function createBusiness(
  client: AppSupabaseClient,
  input: CreateBusinessInput,
): Promise<string> {
  const { data, error } = await client.rpc('create_business', {
    p_name: input.name,
    p_industry: input.industry,
    p_street_address: input.streetAddress,
    p_postal_code: input.postalCode,
    p_city: input.city,
    p_country_code: input.countryCode,
    p_timezone: input.timezone,
  });
  if (error) throw error;
  return data;
}

export async function createLocation(
  client: AppSupabaseClient,
  businessId: string,
  input: LocationInput,
): Promise<LocationRow> {
  const { data, error } = await client
    .from('locations')
    .insert({ business_id: businessId, name: input.name, address: input.address || null })
    .select('id, business_id, name, address')
    .single();
  if (error) throw error;
  return { id: data.id, businessId: data.business_id, name: data.name, address: data.address };
}

export interface BusinessProfile {
  id: string;
  name: string;
  industry: string | null;
  streetAddress: string | null;
  postalCode: string | null;
  city: string | null;
  countryCode: string;
  timezone: string;
}

export async function fetchBusiness(
  client: AppSupabaseClient,
  businessId: string,
): Promise<BusinessProfile> {
  const { data, error } = await client
    .from('businesses')
    .select('id, name, industry, street_address, postal_code, city, country_code, timezone')
    .eq('id', businessId)
    .single();
  if (error) throw error;
  return {
    id: data.id,
    name: data.name,
    industry: data.industry,
    streetAddress: data.street_address,
    postalCode: data.postal_code,
    city: data.city,
    countryCode: data.country_code,
    timezone: data.timezone,
  };
}

export interface MyProfile {
  id: string;
  email: string | null;
  fullName: string;
  preferredLocale: 'de' | 'en';
  avatarPath: string | null;
}

export async function fetchMyProfile(
  client: AppSupabaseClient,
  userId: string,
): Promise<MyProfile> {
  const { data, error } = await client
    .from('profiles')
    .select('id, email, full_name, preferred_locale, avatar_path')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return {
    id: data.id,
    email: data.email,
    fullName: data.full_name,
    preferredLocale: data.preferred_locale === 'en' ? 'en' : 'de',
    avatarPath: data.avatar_path,
  };
}
