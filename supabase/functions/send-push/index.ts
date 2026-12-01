/**
 * send-push
 *
 * Delivers pending notifications (public.notifications) as Expo push messages.
 * Meant to run every minute (pg_cron + pg_net, see docs/NOTIFICATIONS.md) with the header
 * `x-push-secret: <PUSH_DISPATCH_SECRET>`. Each run:
 *   1. creates due shift reminders (enqueue_shift_reminders),
 *   2. claims pending notifications (claim_push_batch: preferences, dedupe, superseded edits),
 *   3. sends generic messages via Expo in chunks of 100 and records the tickets,
 *   4. checks receipts of earlier sends and removes tokens Expo reports as invalid,
 *   5. prunes old delivery rows and devices that stopped registering.
 *
 * Secrets (Edge Function secrets, never in the app): PUSH_DISPATCH_SECRET, and
 * EXPO_ACCESS_TOKEN when "Enhanced push security" is enabled for the Expo project
 * (recommended: without it anyone holding a token could send to that device).
 */
import { createClient } from '@supabase/supabase-js';

import {
  buildMessage,
  chunk,
  isRetryableStatus,
  receiptsToResults,
  ticketsToResults,
  type ClaimedDelivery,
  type DeliveryResult,
  type ExpoPushMessage,
} from '../_shared/push/messages.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;
const SECRET = Deno.env.get('PUSH_DISPATCH_SECRET');
const EXPO_ACCESS_TOKEN = Deno.env.get('EXPO_ACCESS_TOKEN');

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const MAX_BATCHES_PER_RUN = 5;

function expoHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'accept-encoding': 'gzip, deflate',
    'content-type': 'application/json',
  };
  if (EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${EXPO_ACCESS_TOKEN}`;
  return headers;
}

/** POST with up to 3 attempts for 429/5xx/network errors, exponential backoff + jitter. */
async function postExpo(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; json: any; status: number }> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: expoHeaders(),
        body: JSON.stringify(body),
      });
      lastStatus = res.status;
      const json = await res.json().catch(() => null);
      if (res.ok) return { ok: true, json, status: res.status };
      if (!isRetryableStatus(res.status)) return { ok: false, json, status: res.status };
    } catch {
      lastStatus = 0;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt + Math.random() * 250));
  }
  return { ok: false, json: null, status: lastStatus };
}

Deno.serve(async (req) => {
  if (!SECRET || req.headers.get('x-push-secret') !== SECRET) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const stats = { reminders: 0, sent: 0, failed: 0, receipts: 0 };

  const reminders = await admin.rpc('enqueue_shift_reminders');
  if (reminders.error) return Response.json({ error: reminders.error.message }, { status: 500 });
  stats.reminders = reminders.data ?? 0;

  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    const claimed = await admin.rpc('claim_push_batch', { p_limit: 100 });
    if (claimed.error) return Response.json({ error: claimed.error.message }, { status: 500 });
    const deliveries = (claimed.data ?? []) as ClaimedDelivery[];
    if (deliveries.length === 0) break;

    const results: DeliveryResult[] = [];
    const sendable: { id: number; message: ExpoPushMessage }[] = [];
    for (const d of deliveries) {
      const message = buildMessage(d);
      if (message) sendable.push({ id: d.delivery_id, message });
      else results.push({ delivery_id: d.delivery_id, status: 'error', error: 'UnsupportedType' });
    }

    for (const part of chunk(sendable, 100)) {
      const res = await postExpo(
        EXPO_SEND,
        part.map((p) => p.message),
      );
      // Expo unreachable after retries: leave these deliveries pending. The claim expires
      // after 10 minutes and a later run retries them (never beyond 24 h, never twice per
      // device once a ticket was recorded).
      if (!res.ok && (res.status === 0 || isRetryableStatus(res.status))) continue;
      results.push(
        ...ticketsToResults(
          part.map((p) => p.id),
          res.ok ? res.json?.data : null,
          res.ok ? undefined : `HTTP${res.status}`,
        ),
      );
    }

    const done = await admin.rpc('complete_push_batch', { p_results: results });
    if (done.error) return Response.json({ error: done.error.message }, { status: 500 });
    stats.sent += results.filter((r) => r.status === 'ok').length;
    stats.failed += results.filter((r) => r.status === 'error').length;
  }

  const due = await admin.rpc('pending_push_receipts', { p_limit: 1000 });
  if (!due.error && due.data?.length) {
    const ids = (due.data as { ticket_id: string }[]).map((r) => r.ticket_id);
    for (const part of chunk(ids, 1000)) {
      const res = await postExpo(EXPO_RECEIPTS, { ids: part });
      if (!res.ok) break;
      const results = receiptsToResults(res.json?.data);
      if (results.length) await admin.rpc('record_push_receipts', { p_results: results });
      stats.receipts += results.length;
    }
  }

  await admin.rpc('prune_push_data');
  return Response.json(stats);
});
