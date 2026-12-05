import type { TranslationKey } from '@/shared/i18n';

/**
 * Maps errors from Supabase Auth, PostgREST/RPC and the network to a user-facing
 * translation key. Raw server messages are never shown to users.
 */
interface ErrorLike {
  code?: unknown;
  message?: unknown;
  name?: unknown;
  status?: unknown;
}

const AUTH_CODES: Record<string, TranslationKey> = {
  invalid_credentials: 'errors.invalidCredentials',
  email_not_confirmed: 'errors.emailNotConfirmed',
  user_already_exists: 'errors.emailTaken',
  email_exists: 'errors.emailTaken',
  weak_password: 'errors.weakPassword',
  over_email_send_rate_limit: 'errors.emailRateLimited',
  over_request_rate_limit: 'errors.rateLimited',
  flow_state_not_found: 'errors.linkExpired',
  flow_state_expired: 'errors.linkExpired',
  otp_expired: 'errors.linkExpired',
  bad_code_verifier: 'errors.linkOtherDevice',
  pkce_code_verifier_not_found: 'errors.linkOtherDevice',
  session_not_found: 'errors.sessionExpired',
  same_password: 'errors.samePassword',
};

/** Codes returned by the process-pdf-import Edge Function. */
const IMPORT_CODES: Record<string, TranslationKey> = {
  duplicate_file: 'errors.importDuplicate',
  not_pdf: 'errors.importNotPdf',
  empty: 'errors.importNotPdf',
  unreadable: 'errors.importNotPdf',
  too_large: 'errors.importTooLarge',
  encrypted: 'errors.importEncrypted',
  too_many_pages: 'errors.importTooManyPages',
  ocr_unavailable: 'errors.importOcrUnavailable',
  no_shifts_found: 'errors.importNoShifts',
  processing_error: 'errors.importFailed',
  file_missing: 'errors.importFailed',
  already_processed: 'errors.importFailed',
};

const POSTGRES_CODES: Record<string, TranslationKey> = {
  '42501': 'errors.forbidden',
  '23505': 'errors.duplicate',
  '23514': 'errors.invalidData',
  '23503': 'errors.invalidData',
};

export function errorKey(error: unknown): TranslationKey {
  if (!error || typeof error !== 'object') return 'errors.unknown';
  const e = error as ErrorLike;
  const message = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';

  if (code in IMPORT_CODES) return IMPORT_CODES[code] as TranslationKey;
  if (code === 'avatar_unsupportedType') return 'errors.avatarUnsupportedType';
  if (code === 'avatar_tooLarge') return 'errors.avatarTooLarge';
  if (code === 'same_email') return 'errors.sameEmail';
  // Storage rejects files over the bucket limit (413) or of another type.
  if (
    e.status === 413 ||
    e.status === '413' ||
    message.includes('exceeded the maximum allowed size')
  )
    return 'errors.avatarTooLarge';
  if (message.toLowerCase().includes('mime type')) return 'errors.avatarUnsupportedType';
  if (message.includes('can only be changed by your business')) return 'errors.nameLocked';
  if (message.includes('invalid display name')) return 'errors.invalidName';
  if (message.includes('already handled')) return 'errors.requestHandled';
  if (message.includes('too many open change requests')) return 'errors.tooManyRequests';
  if (message.includes('already published; imported shifts')) return 'errors.importPublished';
  if (
    message.includes('must be approved or rejected') ||
    message.includes('approved rows still have errors')
  ) {
    return 'errors.importNotReviewed';
  }
  if (message.includes('already been confirmed')) return 'errors.importAlreadyConfirmed';
  if (message.includes('overlaps an existing shift')) return 'errors.overlap';
  if (message.includes('invitation has already been used')) return 'errors.invitationUsed';
  if (message.includes('invitation has been revoked')) return 'errors.invitationRevoked';
  if (message.includes('invitation has expired')) return 'errors.invitationExpired';
  if (message.includes('email address not verified')) return 'errors.emailNotVerified';
  if (message.includes('too many open QR invitations')) return 'errors.tooManyQrInvitations';
  if (message.includes('invitation is invalid or has expired')) return 'errors.invitationInvalid';
  if (message.includes('cancel them instead')) return 'errors.publishedDelete';
  if (message.includes('without working time')) return 'errors.publishNoWorkingTime';
  if (message.includes('assigned to inactive members')) return 'errors.publishInactive';
  if (message.includes('only draft schedules')) return 'errors.alreadyPublished';
  if (message.includes('archived schedule')) return 'errors.scheduleArchived';
  if (message.includes('within the schedule week')) return 'errors.outsideWeek';
  if (code === '23P01') return 'errors.overlap';
  if (message.includes('already belongs to')) return 'errors.alreadyInBusiness';
  if (message.includes('already a member')) return 'errors.alreadyMember';
  if (message.includes('only owner of a business')) return 'errors.soleOwner';
  if (code && code in AUTH_CODES) return AUTH_CODES[code] as TranslationKey;
  if (code && code in POSTGRES_CODES) return POSTGRES_CODES[code] as TranslationKey;
  if (
    e.name === 'AuthRetryableFetchError' ||
    message.includes('Network request failed') ||
    message.includes('Failed to fetch') ||
    e.status === 0
  ) {
    return 'errors.network';
  }
  if (message.toLowerCase().includes('invalid login credentials'))
    return 'errors.invalidCredentials';
  return 'errors.unknown';
}
