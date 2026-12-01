import {
  buildMessage,
  CHANNEL,
  chunk,
  isRetryableStatus,
  receiptsToResults,
  ticketsToResults,
  type ClaimedDelivery,
} from '../messages.ts';

const delivery = (overrides: Partial<ClaimedDelivery> = {}): ClaimedDelivery => ({
  delivery_id: 7,
  notification_id: '0b0f6c1e-7c1f-4d55-9a55-2a1f4f8f0a11',
  notification_type: 'shift_updated',
  locale: 'de',
  expo_push_token: 'ExponentPushToken[abcdefgh]',
  ...overrides,
});

describe('buildMessage', () => {
  it.each([
    'schedule_published',
    'shift_updated',
    'shift_cancelled',
    'shift_reminder',
    'invitation',
  ])('builds a localized generic message for %s', (type) => {
    const de = buildMessage(delivery({ notification_type: type, locale: 'de' }))!;
    const en = buildMessage(delivery({ notification_type: type, locale: 'en' }))!;
    expect(de.title).toBeTruthy();
    expect(en.title).toBeTruthy();
    expect(de.title).not.toBe(en.title);
    expect(de.channelId).toBe(CHANNEL[type as keyof typeof CHANNEL]);
  });

  it('contains only opaque ids in data, nothing about the employee', () => {
    const m = buildMessage(delivery())!;
    expect(m.data).toEqual({
      notificationId: '0b0f6c1e-7c1f-4d55-9a55-2a1f4f8f0a11',
      type: 'shift_updated',
    });
    expect(Object.keys(m).sort()).toEqual(
      ['body', 'channelId', 'data', 'priority', 'sound', 'title', 'to', 'ttl'].sort(),
    );
  });

  it('never puts times, dates or digits into the visible text', () => {
    for (const type of Object.keys(CHANNEL)) {
      for (const locale of ['de', 'en']) {
        const m = buildMessage(delivery({ notification_type: type, locale }))!;
        expect(`${m.title} ${m.body}`).not.toMatch(/\d/);
      }
    }
  });

  it('falls back to German for unknown or missing locales', () => {
    expect(buildMessage(delivery({ locale: null }))!.title).toBe(
      buildMessage(delivery({ locale: 'de' }))!.title,
    );
  });

  it('refuses types that are never pushed', () => {
    expect(buildMessage(delivery({ notification_type: 'import_completed' }))).toBeNull();
    expect(buildMessage(delivery({ notification_type: 'general' }))).toBeNull();
  });

  it('gives reminders a short time to live', () => {
    expect(
      buildMessage(delivery({ notification_type: 'shift_reminder' }))!.ttl,
    ).toBeLessThanOrEqual(2 * 3600);
  });
});

describe('ticketsToResults', () => {
  it('pairs tickets with deliveries in order', () => {
    expect(
      ticketsToResults(
        [1, 2, 3],
        [
          { status: 'ok', id: 'r1' },
          { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
          { status: 'error', message: 'y' },
        ],
      ),
    ).toEqual([
      { delivery_id: 1, status: 'ok', ticket_id: 'r1' },
      { delivery_id: 2, status: 'error', error: 'DeviceNotRegistered' },
      { delivery_id: 3, status: 'error', error: 'Unknown' },
    ]);
  });

  it('marks deliveries without a ticket as failed with the request error', () => {
    expect(ticketsToResults([1, 2], null, 'HTTP400')).toEqual([
      { delivery_id: 1, status: 'error', error: 'HTTP400' },
      { delivery_id: 2, status: 'error', error: 'HTTP400' },
    ]);
    expect(ticketsToResults([1], [])).toEqual([
      { delivery_id: 1, status: 'error', error: 'NoTicket' },
    ]);
  });
});

describe('receiptsToResults', () => {
  it('maps receipts and skips ids without a receipt yet', () => {
    expect(
      receiptsToResults({
        a: { status: 'ok' },
        b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      }),
    ).toEqual([
      { ticket_id: 'a', status: 'ok' },
      { ticket_id: 'b', status: 'error', error: 'DeviceNotRegistered' },
    ]);
    expect(receiptsToResults(undefined)).toEqual([]);
  });
});

describe('helpers', () => {
  it('chunks to the Expo limits', () => {
    const ids = Array.from({ length: 250 }, (_, i) => i);
    expect(chunk(ids, 100).map((c) => c.length)).toEqual([100, 100, 50]);
    expect(chunk([], 100)).toEqual([]);
    expect(() => chunk(ids, 0)).toThrow(RangeError);
  });

  it('retries only 429 and 5xx', () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(401)).toBe(false);
  });
});
