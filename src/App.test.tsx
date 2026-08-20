import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

function makeToken(payload: Record<string, unknown>) {
  const encode = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'RS256' })}.${encode(payload)}.sig`;
}

function mockGoogleIdentity() {
  let capturedCallback: ((response: { credential: string }) => void) | null = null;
  window.google = {
    accounts: {
      id: {
        initialize: vi.fn(({ callback }) => {
          capturedCallback = callback;
        }),
        renderButton: vi.fn(),
        disableAutoSelect: vi.fn(),
      },
    },
  };
  return {
    signIn(extraClaims: Record<string, unknown> = {}) {
      const token = makeToken({ email: 'student@example.com', exp: 9999999999, ...extraClaims });
      act(() => {
        capturedCallback?.({ credential: token });
      });
      return token;
    },
  };
}

describe('App', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.google = undefined;
  });

  it('shows the Google login screen when signed out', () => {
    mockGoogleIdentity();
    render(<App />);

    expect(screen.getByRole('heading', { name: 'RentGuard SG' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Contract scan' })).not.toBeInTheDocument();
  });

  it('shows the app and signed-in user after a successful Google sign-in', async () => {
    const google = mockGoogleIdentity();
    render(<App />);

    google.signIn({ name: 'Ji-woo Kim' });

    expect(await screen.findByText('Ji-woo Kim')).toBeInTheDocument();
    expect(screen.getByText('student@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Contract scan' })).toBeInTheDocument();
  });

  it('sends the Google ID token as a bearer token when analyzing a contract', async () => {
    const google = mockGoogleIdentity();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ score: 80, summary: 'Looks fine.', findings: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    const token = google.signIn();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Contract scan' }));
    await user.click(screen.getByRole('button', { name: /analyze contract/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/analyze-contract');
    expect(options.headers).toEqual({ Authorization: `Bearer ${token}` });
  }, 10000);

  it('signs the user out and returns to login when the backend rejects the token', async () => {
    const google = mockGoogleIdentity();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    render(<App />);
    google.signIn();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Contract scan' }));
    await user.click(screen.getByRole('button', { name: /analyze contract/i }));

    expect(
      await screen.findByText(/session expired/i, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'RentGuard SG' })).toBeInTheDocument();
  }, 10000);

  it('signs out when the sign-out button is clicked', async () => {
    const google = mockGoogleIdentity();
    render(<App />);
    google.signIn();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /sign out/i }));

    expect(screen.getByRole('heading', { name: 'RentGuard SG' })).toBeInTheDocument();
    expect(screen.queryByText('student@example.com')).not.toBeInTheDocument();
  });
});
