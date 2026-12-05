import { REDACTED, scrubEvent, scrubString } from '../monitoringScrub';

describe('monitoring scrub', () => {
  it('redacts emails, bearer tokens, JWTs and secret URL params', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abcdefghijk';
    expect(scrubString('failed for anna.huber@example.at')).toBe(`failed for ${REDACTED}`);
    expect(scrubString(`Authorization: Bearer ${jwt}`)).not.toContain('eyJ');
    expect(scrubString(`token ${jwt}`)).toBe(`token ${REDACTED}`);
    expect(scrubString('meroday://join?token=abc123&x=1')).toBe(
      `meroday://join?token=${REDACTED}&x=1`,
    );
    expect(scrubString('/reset-password?token_hash=pkce_abc')).toBe(
      `/reset-password?token_hash=${REDACTED}`,
    );
    expect(scrubString('/rest/v1/profiles?email=eq.a@b.co')).not.toContain('a@b.co');
  });

  it('keeps only the user id and drops request data', () => {
    const event = scrubEvent({
      message: 'boom for max@example.com',
      user: { id: 'u1', email: 'max@example.com', ip_address: '1.2.3.4', username: 'max' },
      request: { url: '/x', cookies: 'a=b', headers: { a: 'b' }, data: { name: 'Max' } },
      exception: { values: [{ value: 'cannot reach max@example.com' }] },
    });
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.request).toEqual({ url: '/x' });
    expect(JSON.stringify(event)).not.toContain('max@example.com');
  });

  it('drops a user object without id', () => {
    expect(scrubEvent({ user: { email: 'a@b.co' } }).user).toBeUndefined();
  });
});
