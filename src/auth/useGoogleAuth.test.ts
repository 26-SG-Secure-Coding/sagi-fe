import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGoogleAuth } from './useGoogleAuth';

const STORAGE_KEY = 'rentguard.googleIdToken';

function makeToken(payload: Record<string, unknown>) {
  const encode = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'RS256' })}.${encode(payload)}.sig`;
}

describe('useGoogleAuth', () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.google = undefined;
  });

  it('starts signed-out when no token is stored', () => {
    const { result } = renderHook(() => useGoogleAuth());
    expect(result.current.status).toBe('signed-out');
  });

  it('signs in on a credential response and persists the token', () => {
    const { result } = renderHook(() => useGoogleAuth());
    const token = makeToken({ email: 'student@example.com', name: 'Ji-woo', exp: 9999999999 });

    act(() => {
      result.current.handleCredentialResponse({ credential: token });
    });

    expect(result.current.status).toBe('signed-in');
    if (result.current.status === 'signed-in') {
      expect(result.current.user.email).toBe('student@example.com');
      expect(result.current.idToken).toBe(token);
    }
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(token);
  });

  it('hydrates signed-in state from a valid stored token on mount', () => {
    const token = makeToken({ email: 'stored@example.com', exp: 9999999999 });
    sessionStorage.setItem(STORAGE_KEY, token);

    const { result } = renderHook(() => useGoogleAuth());

    expect(result.current.status).toBe('signed-in');
    if (result.current.status === 'signed-in') {
      expect(result.current.user.email).toBe('stored@example.com');
    }
  });

  it('discards an expired stored token instead of signing in', () => {
    const token = makeToken({ email: 'expired@example.com', exp: 1 });
    sessionStorage.setItem(STORAGE_KEY, token);

    const { result } = renderHook(() => useGoogleAuth());

    expect(result.current.status).toBe('signed-out');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('signs out and clears the stored token', () => {
    const { result } = renderHook(() => useGoogleAuth());
    const token = makeToken({ email: 'student@example.com', exp: 9999999999 });

    act(() => {
      result.current.handleCredentialResponse({ credential: token });
    });
    act(() => {
      result.current.signOut();
    });

    expect(result.current.status).toBe('signed-out');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('calls disableAutoSelect on sign out when the Google SDK is loaded', () => {
    const disableAutoSelect = vi.fn();
    window.google = {
      accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), disableAutoSelect } },
    };

    const { result } = renderHook(() => useGoogleAuth());
    act(() => {
      result.current.signOut();
    });

    expect(disableAutoSelect).toHaveBeenCalled();
  });
});
