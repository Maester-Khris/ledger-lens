import { useState } from 'react';
import { loadSession, clearSession, type UserSession } from '../../lib/session';
import { signIn } from '../../api';

interface AccessBarProps {
  householdId: string | null;
  onHouseholdChange(id: string | null): void;
}

function SignedIn({ session, householdId, onHouseholdChange }: AccessBarProps & { session: UserSession }) {
  const handleHouseholdChange = (value: string) => {
    onHouseholdChange(value || null);
  };

  const handleSignOut = () => {
    clearSession();
    window.location.reload();
  };

  return (
    <div className="ws-chip" data-testid="access-bar">
      <span>
        Signed in as <strong>{session.display_name}</strong>
      </span>
      <select
        aria-label="Household scope"
        value={householdId ?? ''}
        onChange={(e) => handleHouseholdChange(e.target.value)}
      >
        <option value="">All households</option>
        {session.households.map((h) => (
          <option key={h.id} value={h.id}>
            {h.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-secondary btn-sm" onClick={handleSignOut}>
        Sign out
      </button>
    </div>
  );
}

function SignInPicker() {
  const [error, setError] = useState<string | null>(null);

  const handles = ['advisor_a', 'advisor_b', 'advisor_c', 'billing', 'compliance'];

  const handleSignIn = (handle: string) => {
    setError(null);
    signIn(handle)
      .then(() => {
        window.location.reload();
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
  };

  return (
    <div className="ws-chip" data-testid="access-bar">
      <select
        aria-label="Sign in as"
        value=""
        onChange={(e) => {
          if (e.target.value) {
            handleSignIn(e.target.value);
          }
        }}
      >
        <option value="">Sign in as…</option>
        {handles.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function AccessBar({ householdId, onHouseholdChange }: AccessBarProps) {
  const session = loadSession();
  if (session) return <SignedIn session={session} householdId={householdId} onHouseholdChange={onHouseholdChange} />;
  return import.meta.env.VITE_SIGNIN_ENABLED === 'true' ? <SignInPicker /> : null;
}
