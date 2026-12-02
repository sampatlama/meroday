/**
 * calendar-feed
 *
 * Serves a user's own released shifts as an iCal feed. The link carries a random secret
 * (`?t=`); only its SHA-256 hash is stored (table calendar_feeds). Deployed without the
 * JWT check because calendar apps cannot send a login: the secret is the credential.
 * Responses are never cached and the secret is never logged.
 */
import { createClient } from '@supabase/supabase-js';

import { buildCalendar, FEED_LABELS, type FeedShift } from '../_shared/calendar/ics.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;

const DAY = 86_400_000;
const PAST_DAYS = 14;
const FUTURE_DAYS = 120;

const notFound = () =>
  new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }
  const token = new URL(req.url).searchParams.get('t') ?? '';
  if (!/^[0-9a-f]{64}$/.test(token)) return notFound();

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const { data: feed } = await admin
    .from('calendar_feeds')
    .select('user_id')
    .eq('token_hash', await sha256Hex(token))
    .maybeSingle();
  if (!feed) return notFound();

  const [{ data: memberships }, { data: profile }] = await Promise.all([
    admin.from('memberships').select('id').eq('user_id', feed.user_id).eq('status', 'active'),
    admin.from('profiles').select('preferred_locale').eq('id', feed.user_id).maybeSingle(),
  ]);
  const membershipIds = (memberships ?? []).map((m) => m.id);
  const locale = profile?.preferred_locale === 'en' ? 'en' : 'de';

  const now = Date.now();
  let shifts: FeedShift[] = [];
  if (membershipIds.length > 0) {
    const { data: rows } = await admin
      .from('shifts')
      .select(
        'id, starts_at, ends_at, updated_at, status, notes, position_id, location_id, schedule:schedules!inner(status), breaks:shift_breaks(starts_at, ends_at)',
      )
      .in('membership_id', membershipIds)
      .in('schedule.status', ['published', 'archived'])
      .gte('starts_at', new Date(now - PAST_DAYS * DAY).toISOString())
      .lte('starts_at', new Date(now + FUTURE_DAYS * DAY).toISOString())
      .order('starts_at', { ascending: true })
      .limit(1000);

    const positionIds = [...new Set((rows ?? []).map((r) => r.position_id).filter(Boolean))];
    const locationIds = [...new Set((rows ?? []).map((r) => r.location_id).filter(Boolean))];
    const [{ data: positions }, { data: locations }] = await Promise.all([
      positionIds.length
        ? admin.from('positions').select('id, name').in('id', positionIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      locationIds.length
        ? admin.from('locations').select('id, name').in('id', locationIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);
    const positionName = new Map((positions ?? []).map((p) => [p.id, p.name]));
    const locationName = new Map((locations ?? []).map((l) => [l.id, l.name]));

    shifts = (rows ?? []).map((r) => ({
      id: r.id,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      updatedAt: r.updated_at,
      cancelled: r.status === 'cancelled',
      notes: r.notes,
      positionName: r.position_id ? (positionName.get(r.position_id) ?? null) : null,
      workplaceName: locationName.get(r.location_id) ?? null,
      breakMinutes: Math.round(
        ((r.breaks ?? []) as { starts_at: string; ends_at: string }[]).reduce(
          (sum, b) => sum + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000,
          0,
        ),
      ),
    }));
  }

  void admin
    .from('calendar_feeds')
    .update({ last_used_at: new Date().toISOString() })
    .eq('user_id', feed.user_id);

  return new Response(req.method === 'HEAD' ? null : buildCalendar(shifts, FEED_LABELS[locale]), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="meroday-shifts.ics"',
      'Cache-Control': 'no-store',
    },
  });
});
