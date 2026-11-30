import { getZonedParts } from './datetime';

export type GreetingPeriod = 'morning' | 'afternoon' | 'evening';

/** Time-of-day greeting based on the Vienna clock: before 11:00, before 18:00, otherwise evening. */
export function greetingPeriod(now: Date = new Date()): GreetingPeriod {
  const { hour } = getZonedParts(now);
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'afternoon';
  return 'evening';
}
