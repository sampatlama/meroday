import { errorKey } from '../errors';

describe('errorKey', () => {
  it.each([
    [
      { code: 'invalid_credentials', message: 'Invalid login credentials' },
      'errors.invalidCredentials',
    ],
    [{ code: 'user_already_exists' }, 'errors.emailTaken'],
    [{ code: 'weak_password' }, 'errors.weakPassword'],
    [{ code: 'over_email_send_rate_limit' }, 'errors.emailRateLimited'],
    [{ code: 'over_request_rate_limit' }, 'errors.rateLimited'],
    [{ code: 'bad_code_verifier' }, 'errors.linkOtherDevice'],
    [{ code: 'pkce_code_verifier_not_found' }, 'errors.linkOtherDevice'],
    [{ code: '42501', message: 'not allowed to create this invitation' }, 'errors.forbidden'],
    [{ code: '23505', message: 'duplicate key' }, 'errors.duplicate'],
    [
      { code: '42501', message: 'invitation is invalid or has expired' },
      'errors.invitationInvalid',
    ],
    [
      { code: '23505', message: 'you are already a member of this business' },
      'errors.alreadyMember',
    ],
    [
      { code: '23505', message: 'this account already belongs to another business' },
      'errors.alreadyInBusiness',
    ],
    [
      { code: '23514', message: 'you are the only owner of a business; transfer ownership first' },
      'errors.soleOwner',
    ],
    [{ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }, 'errors.network'],
    [new TypeError('Network request failed'), 'errors.network'],
    [{ message: 'something unexpected' }, 'errors.unknown'],
    [null, 'errors.unknown'],
    ['oops', 'errors.unknown'],
  ])('maps %p to %s', (error, key) => {
    expect(errorKey(error)).toBe(key);
  });
});
