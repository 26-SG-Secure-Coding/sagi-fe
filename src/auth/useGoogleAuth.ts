import { useCallback, useState } from 'react';
import { decodeIdToken, type GoogleIdTokenClaims } from './decodeIdToken';

const STORAGE_KEY = 'rentguard.googleIdToken';

export type GoogleUser = {
  email: string;
  name?: string;
  picture?: string;
};

export type GoogleAuthState =
  | { status: 'signed-out' }
  | { status: 'signed-in'; idToken: string; user: GoogleUser };

function toUser(claims: GoogleIdTokenClaims): GoogleUser {
  return { email: claims.email, name: claims.name, picture: claims.picture };
}

function readStoredToken(): { idToken: string; claims: GoogleIdTokenClaims } | null {
  const stored = sessionStorage.getItem(STORAGE_KEY);
  if (!stored) return null;

  try {
    const claims = decodeIdToken(stored);
    if (claims.exp * 1000 <= Date.now()) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { idToken: stored, claims };
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

/** Manages sign-in state from Google Identity Services' ID token. There is no
 * backend session — every /api call re-sends this token and the backend
 * re-verifies it independently, so this hook only needs to hold the token in
 * memory (mirrored to sessionStorage so a page refresh doesn't force a
 * re-login within the same tab) and clear it when the backend rejects it. */
export function useGoogleAuth() {
  const [state, setState] = useState<GoogleAuthState>(() => {
    const stored = readStoredToken();
    return stored
      ? { status: 'signed-in', idToken: stored.idToken, user: toUser(stored.claims) }
      : { status: 'signed-out' };
  });

  const handleCredentialResponse = useCallback((response: { credential: string }) => {
    const claims = decodeIdToken(response.credential);
    sessionStorage.setItem(STORAGE_KEY, response.credential);
    setState({ status: 'signed-in', idToken: response.credential, user: toUser(claims) });
  }, []);

  const signOut = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setState({ status: 'signed-out' });
    window.google?.accounts.id.disableAutoSelect();
  }, []);

  return { ...state, handleCredentialResponse, signOut };
}
