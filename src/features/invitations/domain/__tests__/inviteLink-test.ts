import { buildInviteLink, parseInvitationToken } from '../inviteLink';

const token = 'a'.repeat(32) + '0123456789abcdef'.repeat(2);

describe('parseInvitationToken', () => {
  it.each([
    [token],
    [`  ${token.toUpperCase()} `],
    [`meroday://invite?token=${token}`],
    [`exp://192.168.0.5:8081/--/invite?token=${token}`],
    [`https://app.meroday.at/invite?foo=1&token=${token}&x=y`],
  ])('extracts the token from %s', (input) => {
    expect(parseInvitationToken(input)).toBe(token);
  });

  it.each([
    [''],
    ['hello'],
    ['meroday://invite?token=short'],
    [`meroday://invite?token=${token}zz`],
    [`meroday://invite?tok=${token}`],
  ])('rejects %s', (input) => {
    expect(parseInvitationToken(input)).toBeNull();
  });
});

describe('buildInviteLink', () => {
  it('builds a deep link with the token as a query parameter', () => {
    const createUrl = jest.fn(
      (path: string, { queryParams }: { queryParams: Record<string, string> }) =>
        `meroday://${path}?token=${queryParams.token}`,
    );
    expect(buildInviteLink(token, createUrl)).toBe(`meroday://invite?token=${token}`);
  });

  it('refuses malformed tokens', () => {
    expect(() => buildInviteLink('nope', jest.fn())).toThrow();
  });
});
