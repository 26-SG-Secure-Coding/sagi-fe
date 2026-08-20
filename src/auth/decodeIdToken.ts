export type GoogleIdTokenClaims = {
  email: string;
  name?: string;
  picture?: string;
  /** Unix seconds. The backend re-verifies this independently — this copy is
   * only used to decide when the UI should prompt for a fresh sign-in. */
  exp: number;
};

function base64UrlDecode(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return atob(padded);
}

/** Decodes (without verifying) the payload of a Google-issued ID token (JWT).
 * Signature/expiry/audience are verified server-side on every API call — this
 * is only used client-side to render the signed-in user and pre-empt sending
 * a token we already know has expired. */
export function decodeIdToken(token: string): GoogleIdTokenClaims {
  const segments = token.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed ID token');
  }

  const claims = JSON.parse(base64UrlDecode(segments[1])) as Partial<GoogleIdTokenClaims>;
  if (!claims.email || !claims.exp) {
    throw new Error('ID token is missing required claims');
  }

  return {
    email: claims.email,
    name: claims.name,
    picture: claims.picture,
    exp: claims.exp,
  };
}
