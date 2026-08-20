import { describe, expect, it } from 'vitest';
import { decodeIdToken } from './decodeIdToken';

function makeToken(payload: Record<string, unknown>) {
  const encode = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(payload)}.fake-signature`;
}

describe('decodeIdToken', () => {
  it('extracts email, name, picture, exp from a well-formed token', () => {
    const token = makeToken({
      email: 'student@example.com',
      name: 'Ji-woo Kim',
      picture: 'https://example.com/avatar.png',
      exp: 9999999999,
    });

    expect(decodeIdToken(token)).toEqual({
      email: 'student@example.com',
      name: 'Ji-woo Kim',
      picture: 'https://example.com/avatar.png',
      exp: 9999999999,
    });
  });

  it('throws when the email claim is missing', () => {
    const token = makeToken({ exp: 9999999999 });
    expect(() => decodeIdToken(token)).toThrow('missing required claims');
  });

  it('throws when the exp claim is missing', () => {
    const token = makeToken({ email: 'student@example.com' });
    expect(() => decodeIdToken(token)).toThrow('missing required claims');
  });

  it('throws on a malformed token', () => {
    expect(() => decodeIdToken('not-a-jwt')).toThrow('Malformed ID token');
  });

  it('decodes a payload that base64-encodes to non-urlsafe characters', () => {
    const token = makeToken({ email: 'a+b/c@example.com', exp: 1000 });
    expect(decodeIdToken(token).email).toBe('a+b/c@example.com');
  });
});
