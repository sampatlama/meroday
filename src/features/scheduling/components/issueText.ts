import type { TranslationKey, TranslationParams } from '@/shared/i18n';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import type { ScheduleIssue } from '../domain/validation';

type T = (key: TranslationKey, params?: TranslationParams) => string;

/** Human-readable, translated text for a validation issue. */
export function issueText(issue: ScheduleIssue, t: T): string {
  const hours = (minutes: unknown) =>
    t('common.hours', { value: formatMinutesAsHours(Math.max(0, Number(minutes) || 0)) });
  switch (issue.code) {
    case 'restPeriod':
      return t('scheduleIssues.restPeriod', { hours: hours(issue.params?.restMinutes) });
    case 'longDay':
      return t('scheduleIssues.longDay', { hours: hours(issue.params?.minutes) });
    default:
      return t(`scheduleIssues.${issue.code}`);
  }
}
