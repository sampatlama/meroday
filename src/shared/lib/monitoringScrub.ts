/**
 * Privacy filter for error reports. MeroDay handles employee personal data (names, emails,
 * schedules), so nothing identifying may leave the device except the opaque user id.
 * Pure and dependency-free so it can be unit-tested.
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;
// Invitation tokens and similar secrets in deep links / query strings.
const SECRET_PARAM =
  /([?&#](?:token|token_hash|access_token|refresh_token|code|key|apikey)=)[^&#\s]+/gi;

export const REDACTED = '[redacted]';

export function scrubString(value: string): string {
  return value
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, REDACTED)
    .replace(SECRET_PARAM, `$1${REDACTED}`)
    .replace(EMAIL, REDACTED);
}

function scrubDeep(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = scrubDeep(v, depth + 1);
  }
  return out;
}

interface Scrubbable {
  user?: { id?: unknown } | undefined;
  request?: Record<string, unknown>;
}

/** Removes personal data from an error event or breadcrumb; keeps only `user.id`. */
export function scrubEvent<T extends object>(event: T): T {
  const copy = scrubDeep(event, 0) as Scrubbable;
  if (copy.user && typeof copy.user === 'object') {
    copy.user = copy.user.id ? { id: String(copy.user.id) } : undefined;
  }
  if (copy.request && typeof copy.request === 'object') {
    delete copy.request.cookies;
    delete copy.request.headers;
    delete copy.request.data;
    delete copy.request.query_string;
  }
  return copy as T;
}
