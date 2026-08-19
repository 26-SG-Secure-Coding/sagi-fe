import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCRIPT_LOAD_TIMEOUT_MS = 8000;
const SCRIPT_POLL_INTERVAL_MS = 100;

export function LoginView({
  message,
  onCredential,
}: {
  message?: string;
  onCredential: (response: { credential: string }) => void;
}) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [scriptTimedOut, setScriptTimedOut] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    function trySetup(): boolean {
      if (!window.google?.accounts?.id || !buttonRef.current) return false;

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID as string,
        callback: onCredential,
      });
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
      });
      return true;
    }

    // The GIS script tag is `async defer`, so it may already have executed by
    // the time this effect runs (no need to wait a poll interval) — but check
    // again on a timer in case it's still loading over the network.
    if (trySetup()) return;

    let elapsed = 0;
    const poll = window.setInterval(() => {
      if (trySetup()) {
        window.clearInterval(poll);
        return;
      }

      elapsed += SCRIPT_POLL_INTERVAL_MS;
      if (elapsed >= SCRIPT_LOAD_TIMEOUT_MS) {
        window.clearInterval(poll);
        setScriptTimedOut(true);
      }
    }, SCRIPT_POLL_INTERVAL_MS);

    return () => window.clearInterval(poll);
  }, [onCredential]);

  return (
    <main className="login-screen">
      <section className="login-card">
        <ShieldAlert size={36} aria-hidden="true" />
        <h1>RentGuard SG</h1>
        <p className="lead">
          Sign in with your Google account to scan a tenancy agreement for risky clauses.
        </p>

        {message ? <p className="form-error">{message}</p> : null}

        {GOOGLE_CLIENT_ID ? (
          <>
            <div ref={buttonRef} className="google-button-slot" />
            {scriptTimedOut ? (
              <p className="form-error">
                Could not load Google Sign-In. Check your connection and refresh the page.
              </p>
            ) : null}
          </>
        ) : (
          <p className="form-error">
            VITE_GOOGLE_CLIENT_ID is not set — Google sign-in cannot load.
          </p>
        )}
      </section>
    </main>
  );
}
