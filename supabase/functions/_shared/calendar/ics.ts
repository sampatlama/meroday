/** Minimal RFC 5545 writer for the calendar feed. Pure, no I/O. */

export interface FeedShift {
  id: string;
  startsAt: string;
  endsAt: string;
  updatedAt: string;
  cancelled: boolean;
  notes: string | null;
  positionName: string | null;
  workplaceName: string | null;
  breakMinutes: number;
}

export interface FeedLabels {
  calendarName: string;
  shift: string;
  position: string;
  break: string;
  minutes: string;
}

const enc = new TextEncoder();

export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\;')
    .replace(/,/g, '\\,');
}

/** Folds a content line at 75 octets, continuing with a leading space (RFC 5545 3.1). */
export function foldLine(line: string): string {
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > limit) {
      parts.push(current);
      current = '';
      size = 0;
      limit = 74; // the leading space counts
    }
    current += ch;
    size += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function utcStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildCalendar(shifts: FeedShift[], labels: FeedLabels): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meroday//Shifts//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(labels.calendarName)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const s of shifts) {
    const title = s.positionName ? `${labels.shift} · ${s.positionName}` : labels.shift;
    const description = [
      s.positionName ? `${labels.position}: ${s.positionName}` : null,
      s.breakMinutes > 0 ? `${labels.break}: ${s.breakMinutes} ${labels.minutes}` : null,
      s.notes?.trim() || null,
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:shift-${s.id}@meroday`,
      `DTSTAMP:${utcStamp(s.updatedAt)}`,
      `LAST-MODIFIED:${utcStamp(s.updatedAt)}`,
      `SEQUENCE:${Math.floor(Date.parse(s.updatedAt) / 60000)}`,
      `DTSTART:${utcStamp(s.startsAt)}`,
      `DTEND:${utcStamp(s.endsAt)}`,
      `SUMMARY:${escapeText(title)}`,
      `STATUS:${s.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      'TRANSP:OPAQUE',
    );
    if (s.workplaceName) lines.push(`LOCATION:${escapeText(s.workplaceName)}`);
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export const FEED_LABELS: Record<'de' | 'en', FeedLabels> = {
  de: { calendarName: 'Meroday Schichten', shift: 'Schicht', position: 'Position', break: 'Pause', minutes: 'Min.' },
  en: { calendarName: 'Meroday shifts', shift: 'Shift', position: 'Position', break: 'Break', minutes: 'min' },
};
