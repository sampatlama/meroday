import { normalizeWebBaseUrl, resolveWebBaseUrl } from '@/shared/config/webUrl';

import {
  filterInvitations,
  invitationDisplayStatus,
  parseInvitationState,
  timeRemaining,
} from '../invitationStatus';
import { buildPublicInviteLink, parseInvitationToken } from '../inviteLink';
import { encodeQr, QR_QUIET_ZONE, qrRuns, qrSvg } from '../qrCode';
import { buildQrPrintHtml, qrFileName } from '../qrPrint';

const token = 'ab'.repeat(32);
const now = new Date('2026-12-02T10:00:00Z');

describe('public invite links', () => {
  it('builds the https link a QR code encodes', () => {
    expect(buildPublicInviteLink('https://meroday.sampattv.workers.dev/', token)).toBe(
      `https://meroday.sampattv.workers.dev/invite?token=${token}`,
    );
  });

  it('round-trips through the link parser', () => {
    expect(parseInvitationToken(buildPublicInviteLink('https://app.example.at', token))).toBe(
      token,
    );
  });

  it('refuses bad tokens and bad base URLs', () => {
    expect(() => buildPublicInviteLink('https://app.example.at', 'nope')).toThrow();
    expect(() => buildPublicInviteLink('http://app.example.at', token)).toThrow();
  });

  it.each([
    ['https://meroday.sampattv.workers.dev', 'https://meroday.sampattv.workers.dev'],
    ['  https://app.example.at/base/ ', 'https://app.example.at/base'],
    ['https://app.example.at/?x=1#y', 'https://app.example.at'],
    ['http://localhost:8082', 'http://localhost:8082'],
    ['http://127.0.0.1:8081/', 'http://127.0.0.1:8081'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeWebBaseUrl(input)).toBe(expected);
  });

  it.each([
    [''],
    [undefined],
    ['not a url'],
    ['http://app.example.at'],
    ['javascript:alert(1)'],
    ['meroday://invite'],
    ['https://user:pw@app.example.at'],
  ])('rejects %s', (input) => {
    expect(normalizeWebBaseUrl(input)).toBeNull();
  });

  it('prefers the configured address and falls back to the web origin', () => {
    expect(resolveWebBaseUrl('https://a.example.at', 'https://b.example.at')).toBe(
      'https://a.example.at',
    );
    expect(resolveWebBaseUrl(undefined, 'https://b.example.at')).toBe('https://b.example.at');
    expect(resolveWebBaseUrl('http://insecure.example.at', null)).toBeNull();
  });
});

describe('invitation status', () => {
  const inFuture = '2026-12-03T10:00:00Z';
  const inPast = '2026-12-01T10:00:00Z';

  it('derives expired from a pending row past its expiry', () => {
    expect(invitationDisplayStatus({ status: 'pending', expiresAt: inFuture }, now)).toBe(
      'pending',
    );
    expect(invitationDisplayStatus({ status: 'pending', expiresAt: inPast }, now)).toBe('expired');
    expect(invitationDisplayStatus({ status: 'accepted', expiresAt: inPast }, now)).toBe(
      'accepted',
    );
    expect(invitationDisplayStatus({ status: 'revoked', expiresAt: inFuture }, now)).toBe(
      'revoked',
    );
  });

  it('counts the time left in whole minutes, rounding up', () => {
    expect(timeRemaining('2026-12-03T10:00:00Z', now)).toEqual({ hours: 24, minutes: 0 });
    expect(timeRemaining('2026-12-02T10:00:30Z', now)).toEqual({ hours: 0, minutes: 1 });
    expect(timeRemaining('2026-12-02T09:59:59Z', now)).toBeNull();
    expect(timeRemaining('garbage', now)).toBeNull();
  });

  it('filters rows by derived status', () => {
    const rows = [
      { id: 'a', status: 'pending' as const, expiresAt: inFuture },
      { id: 'b', status: 'pending' as const, expiresAt: inPast },
      { id: 'c', status: 'accepted' as const, expiresAt: inPast },
      { id: 'd', status: 'revoked' as const, expiresAt: inFuture },
    ];
    expect(filterInvitations(rows, 'pending', now).map((r) => r.id)).toEqual(['a']);
    expect(filterInvitations(rows, 'expired', now).map((r) => r.id)).toEqual(['b']);
    expect(filterInvitations(rows, 'accepted', now).map((r) => r.id)).toEqual(['c']);
    expect(filterInvitations(rows, 'revoked', now).map((r) => r.id)).toEqual(['d']);
    expect(filterInvitations(rows, 'all', now)).toHaveLength(4);
  });

  it('treats unknown preview states as not found', () => {
    expect(parseInvitationState('used')).toBe('used');
    expect(parseInvitationState('something')).toBe('not_found');
    expect(parseInvitationState(undefined)).toBe('not_found');
  });
});

describe('QR code', () => {
  const link = `https://meroday.sampattv.workers.dev/invite?token=${token}`;

  it('encodes a square matrix with finder patterns in three corners', () => {
    const qr = encodeQr(link);
    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect((qr.size - 17) % 4).toBe(0);
    for (const [x, y] of [
      [0, 0],
      [qr.size - 7, 0],
      [0, qr.size - 7],
    ]) {
      // Outer ring of each 7×7 finder pattern is dark, the ring inside it light.
      expect(qr.dark(x!, y!)).toBe(true);
      expect(qr.dark(x! + 6, y! + 6)).toBe(true);
      expect(qr.dark(x! + 1, y! + 1)).toBe(false);
      expect(qr.dark(x! + 3, y! + 3)).toBe(true);
    }
  });

  it('turns modules into runs that cover exactly the dark modules', () => {
    const qr = encodeQr(link);
    const runs = qrRuns(qr);
    let dark = 0;
    for (let y = 0; y < qr.size; y += 1) {
      for (let x = 0; x < qr.size; x += 1) if (qr.dark(x, y)) dark += 1;
    }
    expect(runs.reduce((sum, r) => sum + r.length, 0)).toBe(dark);
    for (const r of runs) {
      for (let i = 0; i < r.length; i += 1) expect(qr.dark(r.x + i, r.y)).toBe(true);
    }
  });

  it('exports a standalone SVG with a quiet zone and escaped title', () => {
    const qr = encodeQr(link);
    const svg = qrSvg(qr, { moduleSize: 10, title: 'Join "A & B" <now>' });
    const total = qr.size + QR_QUIET_ZONE * 2;
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    expect(svg).toContain(`width="${total * 10}"`);
    expect(svg).toContain('<title>Join &quot;A &amp; B&quot; &lt;now&gt;</title>');
    expect(svg).not.toContain(token);
  });

  it('builds a print page that escapes business text', () => {
    const html = buildQrPrintHtml({
      svg: '<svg></svg>',
      heading: 'Join <script>alert(1)</script>',
      body: 'Scan',
      validity: 'Valid until 3 Dec',
      lang: 'en',
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<svg></svg>');
  });

  it('makes safe download file names', () => {
    expect(qrFileName('Café Müller & Söhne', '2026-12-02T10:00:00Z', 'png')).toBe(
      'meroday-invite-cafe-muller-sohne-2026-12-02.png',
    );
    expect(qrFileName('!!!', '2026-12-02', 'svg')).toBe('meroday-invite-business-2026-12-02.svg');
  });
});
