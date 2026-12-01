import { useLocalSearchParams } from 'expo-router';

import { CalendarSyncScreen } from '@/features/calendar';

export default function CalendarSyncRoute() {
  const { shiftId } = useLocalSearchParams<{ shiftId?: string }>();
  return <CalendarSyncScreen initialShiftId={shiftId} />;
}
