import { authMethods, verifiedByEmailCode } from '../sessionAuth';

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (claims: object) => `${encode({ alg: 'HS256' })}.${encode(claims)}.signature`;

describe('authMethods', () => {
  it('reads Supabase amr entries', () => {
    expect(authMethods(token({ amr: [{ method: 'otp', timestamp: 1 }] }))).toEqual(['otp']);
    expect(authMethods(token({ amr: [{ method: 'password', timestamp: 1 }] }))).toEqual([
      'password',
    ]);
    expect(authMethods(token({ amr: ['otp', 'mfa'] }))).toEqual(['otp', 'mfa']);
  });

  it('handles non-ASCII claims', () => {
    expect(authMethods(token({ email: 'jürgen@example.at', amr: [{ method: 'otp' }] }))).toEqual([
      'otp',
    ]);
  });

  it.each([[null], [undefined], [''], ['abc'], ['a.%%%.c'], [token({})], [token({ amr: 'otp' })]])(
    'returns nothing for %s',
    (value) => {
      expect(authMethods(value)).toEqual([]);
    },
  );
});

describe('verifiedByEmailCode', () => {
  it('is true only for code sessions', () => {
    expect(verifiedByEmailCode(token({ amr: [{ method: 'otp' }] }))).toBe(true);
    expect(verifiedByEmailCode(token({ amr: [{ method: 'password' }] }))).toBe(false);
    expect(verifiedByEmailCode(null)).toBe(false);
  });
});
