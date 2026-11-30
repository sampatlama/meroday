/**
 * Formats a duration in whole minutes as `H:MM` (e.g. 450 -> "7:30").
 * Used for displaying planned working hours. Negative values are rejected
 * because a planned duration can never be negative.
 */
export function formatMinutesAsHours(totalMinutes: number): string {
  if (!Number.isInteger(totalMinutes)) {
    throw new RangeError(`Expected whole minutes, received ${totalMinutes}`);
  }
  if (totalMinutes < 0) {
    throw new RangeError(`Duration cannot be negative, received ${totalMinutes}`);
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
}
