import { useLocalSearchParams } from 'expo-router';

import { ShiftCalendarButton } from '@/features/calendar';
import { ShiftDetailScreen } from '@/features/scheduling';

export default function ShiftDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ShiftDetailScreen shiftId={id} calendarAction={<ShiftCalendarButton shiftId={id} />} />;
}
