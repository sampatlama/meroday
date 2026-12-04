import { useQuery } from '@tanstack/react-query';

import { fetchShiftById } from '@/features/scheduling/api/scheduleApi';
import { ShiftEditorSheet } from '@/features/scheduling/components/ShiftEditorSheet';
import { localDay } from '@/features/scheduling/domain/shiftTimes';
import type { Shift } from '@/features/scheduling/domain/types';
import { useRosterWeek } from '@/features/scheduling/hooks/useRosterWeek';
import { requireSupabase } from '@/shared/lib/supabase';
import { startOfWeek } from '@/shared/utils/datetime';

/** The schedule's own shift editor for a shift created from an import row. */
export function ImportShiftEditor({ shiftId, onClose }: { shiftId: string; onClose: () => void }) {
  const shift = useQuery({
    queryKey: ['importShift', shiftId],
    queryFn: () => fetchShiftById(requireSupabase(), shiftId),
    // The editor starts from this value: never from a stale one.
    gcTime: 0,
  });
  return shift.data ? <Editor shift={shift.data} onClose={onClose} /> : null;
}

function Editor({ shift, onClose }: { shift: Shift; onClose: () => void }) {
  const weekStart = startOfWeek(localDay(shift.startsAt));
  const week = useRosterWeek({
    businessId: shift.businessId,
    locationId: shift.locationId,
    weekStart,
  });
  if (!week.data) return null;
  return (
    <ShiftEditorSheet
      target={{ kind: 'edit', shift }}
      onClose={onClose}
      days={week.days}
      weekStart={weekStart}
      members={week.members}
      positions={week.catalog.positions}
      scheduleStatus={week.schedule?.status ?? null}
      weekShifts={week.data.weekShifts}
      contextShifts={week.data.context}
      ensureScheduleId={async () => shift.scheduleId}
    />
  );
}
