import { useCallback, useMemo, useState } from 'react';

import { addDays, startOfWeek, todayKey, weekDays, type DateKey } from '@/shared/utils/datetime';

/**
 * UI state for browsing a schedule week by week with one selected day.
 * Starts on the current Vienna week with today selected.
 */
export function useWeekSelection(initialDay: DateKey = todayKey()) {
  const [selectedDay, setSelectedDay] = useState<DateKey>(initialDay);
  const weekStart = startOfWeek(selectedDay);
  const days = useMemo(() => weekDays(weekStart), [weekStart]);

  const goToPreviousWeek = useCallback(() => setSelectedDay((d) => addDays(d, -7)), []);
  const goToNextWeek = useCallback(() => setSelectedDay((d) => addDays(d, 7)), []);

  return { selectedDay, setSelectedDay, weekStart, days, goToPreviousWeek, goToNextWeek };
}
