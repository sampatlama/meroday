import * as Sentry from '@sentry/react-native';

import { scrubEvent } from './monitoringScrub';

/**
 * Error monitoring (Sentry). Enabled only in release builds that have a DSN
 * (`EXPO_PUBLIC_SENTRY_DSN`, set per EAS environment). Without a DSN, or in development,
 * every function here is a no-op. Personal data is stripped in `scrubEvent`; the only user
 * attribute ever sent is the opaque Supabase user id.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

export const monitoringEnabled = Boolean(dsn) && !__DEV__;

export function initMonitoring(): void {
  if (!monitoringEnabled) return;
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_APP_ENV ?? 'production',
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    integrations: [Sentry.expoRouterIntegration()],
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubEvent(breadcrumb),
  });
}

/** Reports an unexpected error. Expected, user-facing errors must not be reported. */
export function captureError(error: unknown): void {
  if (!monitoringEnabled) return;
  Sentry.captureException(error);
}

/** Attributes events to a user by id only (never email or name). */
export function setMonitoringUser(userId: string | null): void {
  if (!monitoringEnabled) return;
  Sentry.setUser(userId ? { id: userId } : null);
}

export const wrapRoot = Sentry.wrap;
