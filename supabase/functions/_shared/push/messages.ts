/**
 * Push message building and Expo ticket/receipt handling for `send-push`.
 *
 * Privacy rule: push payloads travel through Expo, Apple and Google and are shown on lock
 * screens, so they contain NO employee data: no names, shift times, places, business names
 * or notes. Only a generic, localized title/body and two opaque fields the app needs to open
 * the right screen after loading the details over an authenticated connection:
 *   data = { notificationId, type }
 *
 * Pure TypeScript (no Deno/Node APIs) so it runs in the Edge Function and in Jest.
 */

export type PushType =
  'schedule_published' | 'shift_updated' | 'shift_cancelled' | 'shift_reminder' | 'invitation';

export type PushLocale = 'de' | 'en';

/** One row returned by `claim_push_batch`. */
export interface ClaimedDelivery {
  delivery_id: number;
  notification_id: string;
  notification_type: string;
  locale: string | null;
  expo_push_token: string;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: { notificationId: string; type: PushType };
  sound: 'default';
  priority: 'high' | 'default';
  channelId: string;
  /** Seconds; stale schedule news is not worth delivering days later. */
  ttl: number;
}

const TEXT: Record<PushType, Record<PushLocale, { title: string; body: string }>> = {
  schedule_published: {
    de: {
      title: 'Neuer Dienstplan',
      body: 'Ein neuer Dienstplan ist verfügbar. Tippe, um ihn anzusehen.',
    },
    en: { title: 'New schedule', body: 'A new schedule is available. Tap to view it.' },
  },
  shift_updated: {
    de: {
      title: 'Schicht geändert',
      body: 'Eine deiner Schichten wurde geändert. Tippe für Details.',
    },
    en: { title: 'Shift changed', body: 'One of your shifts was changed. Tap for details.' },
  },
  shift_cancelled: {
    de: {
      title: 'Schicht entfällt',
      body: 'Eine deiner Schichten wurde abgesagt. Tippe für Details.',
    },
    en: { title: 'Shift cancelled', body: 'One of your shifts was cancelled. Tap for details.' },
  },
  shift_reminder: {
    de: {
      title: 'Schicht beginnt bald',
      body: 'Deine nächste Schicht beginnt bald. Tippe für Details.',
    },
    en: { title: 'Shift starting soon', body: 'Your next shift starts soon. Tap for details.' },
  },
  invitation: {
    de: { title: 'Neue Einladung', body: 'Du wurdest in ein Team auf Meroday eingeladen.' },
    en: { title: 'New invitation', body: 'You have been invited to join a team on Meroday.' },
  },
};

/** Android channel per type; must match the channels the app creates. */
export const CHANNEL: Record<PushType, string> = {
  schedule_published: 'schedule',
  shift_updated: 'schedule',
  shift_cancelled: 'schedule',
  shift_reminder: 'reminders',
  invitation: 'general',
};

const TTL_SECONDS: Record<PushType, number> = {
  schedule_published: 3 * 24 * 3600,
  shift_updated: 24 * 3600,
  shift_cancelled: 24 * 3600,
  shift_reminder: 2 * 3600,
  invitation: 7 * 24 * 3600,
};

export const isPushType = (value: string): value is PushType => value in TEXT;

const toLocale = (value: string | null): PushLocale => (value === 'en' ? 'en' : 'de');

/** Builds the Expo message for one delivery, or null for a type that is never pushed. */
export function buildMessage(delivery: ClaimedDelivery): ExpoPushMessage | null {
  const type = delivery.notification_type;
  if (!isPushType(type)) return null;
  const text = TEXT[type][toLocale(delivery.locale)];
  return {
    to: delivery.expo_push_token,
    title: text.title,
    body: text.body,
    data: { notificationId: delivery.notification_id, type },
    sound: 'default',
    priority: type === 'shift_reminder' || type === 'shift_cancelled' ? 'high' : 'default',
    channelId: CHANNEL[type],
    ttl: TTL_SECONDS[type],
  };
}

/** Expo accepts at most 100 messages per send request and 1000 ids per receipt request. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size < 1) throw new RangeError('chunk size must be positive');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface DeliveryResult {
  delivery_id: number;
  status: 'ok' | 'error';
  ticket_id?: string;
  error?: string;
}

/** Pairs Expo tickets (same order as the messages) with delivery ids. */
export function ticketsToResults(
  deliveryIds: readonly number[],
  tickets: readonly ExpoTicket[] | null | undefined,
  requestError?: string,
): DeliveryResult[] {
  return deliveryIds.map((delivery_id, i) => {
    const ticket = tickets?.[i];
    if (!ticket) {
      return { delivery_id, status: 'error', error: requestError ?? 'NoTicket' };
    }
    if (ticket.status === 'ok' && ticket.id) {
      return { delivery_id, status: 'ok', ticket_id: ticket.id };
    }
    return {
      delivery_id,
      status: 'error',
      error: ticket.details?.error ?? 'Unknown',
    };
  });
}

export interface ExpoReceipt {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

export interface ReceiptResult {
  ticket_id: string;
  status: 'ok' | 'error';
  error?: string;
}

/** Converts a getReceipts response; ids without a receipt yet are left out (checked later). */
export function receiptsToResults(
  receipts: Record<string, ExpoReceipt> | null | undefined,
): ReceiptResult[] {
  return Object.entries(receipts ?? {}).map(([ticket_id, r]) =>
    r.status === 'ok'
      ? { ticket_id, status: 'ok' }
      : { ticket_id, status: 'error', error: r.details?.error ?? 'Unknown' },
  );
}

/** Only HTTP 429 and 5xx are worth retrying (Expo guidance); 4xx means a bad request. */
export const isRetryableStatus = (status: number) => status === 429 || status >= 500;
