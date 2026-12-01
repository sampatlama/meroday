import { APP_TIMEZONE } from '@/shared/constants/app';

import type { DeviceEvent, EventContent } from './types';

const MINUTE = 60_000;

function toMs(value: string | Date): number {
  const ms = typeof value === 'string' ? Date.parse(value) : value.getTime();
  // Calendars store minute precision; compare at that precision.
  return Math.round(ms / MINUTE) * MINUTE;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\r\n?/g, '\n').trim();
}

/** djb2 string hash, hex. Not cryptographic: only used to detect changes. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

/**
 * Stable fingerprint of event content. Comparing the fingerprint of what Meroday last
 * wrote with the event as it is now on the device tells whether the user edited it.
 */
export function fingerprint(
  content: Pick<EventContent, 'title' | 'startDate' | 'endDate' | 'location' | 'notes'>,
): string {
  return hash(
    [
      normalizeText(content.title),
      toMs(content.startDate),
      toMs(content.endDate),
      normalizeText(content.location),
      normalizeText(content.notes),
    ].join('␟'),
  );
}

export function deviceFingerprint(event: DeviceEvent): string {
  return fingerprint({
    title: event.title,
    startDate: new Date(toMs(event.startDate)).toISOString(),
    endDate: new Date(toMs(event.endDate)).toISOString(),
    location: event.location ?? '',
    notes: event.notes ?? '',
  });
}

/** True when a device event occupies exactly the slot and title of `content`. */
export function sameSlot(event: DeviceEvent, content: EventContent): boolean {
  return (
    toMs(event.startDate) === toMs(content.startDate) &&
    toMs(event.endDate) === toMs(content.endDate) &&
    normalizeText(event.title) === normalizeText(content.title)
  );
}

export interface EventLabels {
  /** e.g. "Schicht" / "Shift" */
  shift: string;
  workplace: string;
  position: string;
  break: string;
  planned: string;
  exportedBy: string;
}

export interface EventShiftInput {
  startsAt: string;
  endsAt: string;
  notes: string | null;
  positionName?: string;
  workplaceName?: string;
  /** Already formatted, e.g. "30 min". */
  breakText?: string;
  /** Already formatted, e.g. "7:30 h". */
  plannedText: string;
}

/**
 * Builds the device event for a shift. Start/end are the exact stored instants and the
 * event is pinned to Europe/Vienna, so overnight shifts and DST changes keep their real
 * duration on any device timezone.
 */
export function buildEventContent(shift: EventShiftInput, labels: EventLabels): EventContent {
  const what = shift.positionName ?? labels.shift;
  const title = shift.workplaceName ? `${what} · ${shift.workplaceName}` : what;
  const lines = [
    shift.workplaceName ? `${labels.workplace}: ${shift.workplaceName}` : null,
    shift.positionName ? `${labels.position}: ${shift.positionName}` : null,
    shift.breakText ? `${labels.break}: ${shift.breakText}` : null,
    `${labels.planned}: ${shift.plannedText}`,
    shift.notes?.trim() ? `\n${shift.notes.trim()}` : null,
    `\n${labels.exportedBy}`,
  ].filter((l): l is string => l !== null);
  return {
    title,
    startDate: new Date(shift.startsAt).toISOString(),
    endDate: new Date(shift.endsAt).toISOString(),
    location: shift.workplaceName ?? '',
    notes: lines.join('\n'),
    timeZone: APP_TIMEZONE,
  };
}
