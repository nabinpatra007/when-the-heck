import { useCallback, useEffect, useState } from 'react';
import type { AccountStatus } from '../../shared/account';
import { packNames } from './Landing';
import { topicNames } from '../../shared/topics';

export function useAccountStatus(finished: boolean) {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [revision, update] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/account', { signal: abort.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data: AccountStatus = await response.json();
        if (!abort.signal.aborted) {
          setStatus(data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setStatus(null);
          setFailed(true);
        }
      });
    return () => abort.abort();
  }, [revision, finished]);
  const refresh = useCallback(() => update((n) => n + 1), []);
  return { status, failed, refresh };
}

export type ProfileState = ReturnType<typeof useAccountStatus>;
export function AccountPanel({
  open,
  playing,
  profile,
  sessionChanged,
}: {
  open: boolean;
  playing: boolean;
  profile: ProfileState;
  sessionChanged: () => void;
}) {
  const { status, failed } = profile;
  const [mode, setMode] = useState<'signup' | 'login' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) {
      setMode(null);
      setError('');
    }
  }, [open]);
  async function submit(
    action: 'signup' | 'login' | 'logout',
    form?: HTMLFormElement,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/account/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          form ? Object.fromEntries(new FormData(form)) : {},
        ),
      });
      if (!r.ok) {
        const data = await r.json();
        throw Error(data.error || 'Try again.');
      }
      // A new socket handshake carries the new HTTP-only session cookie.
      sessionChanged();
      setMode(null);
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
      setBusy(false);
    }
  }
  const account = status?.account;
  return (
    <section className="account-panel" aria-label="Account progress">
      {status &&
        (!status.available ? (
          <p>
            Sign-in is currently unavailable. You can still play solo as a
            guest.
          </p>
        ) : account ? (
          <>
            <strong>Signed in as {account.username}</strong>
            <p>
              {account.soloRuns} solo runs · {account.duels} duels ·{' '}
              {account.wins} duel wins
            </p>
            <p>
              Daily streak: <b>{account.currentStreak}</b> · Longest:{' '}
              <b>{account.longestStreak}</b>
            </p>
            <small>
              Finish a solo run or duel to count the day. Days reset at midnight
              UTC.
            </small>
            {account.bests.length > 0 && (
              <details>
                <summary>Personal bests by topic</summary>
                <ul>
                  {account.bests.map((b) => (
                    <li key={b.pack + b.topic}>
                      {packNames[b.pack]} · {topicNames[b.topic]}{' '}
                      <b>{b.score}/20</b>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!playing && (
              <button onClick={() => void submit('logout')} disabled={busy}>
                Sign out
              </button>
            )}
          </>
        ) : playing ? (
          <p>Guest run · Sign in on the home screen to save future results.</p>
        ) : (
          <>
            <p>
              Sign in to duel other players and save your scores, streaks, and
              records.
            </p>
            {!mode ? (
              <div className="account-actions">
                <button onClick={() => setMode('signup')}>Sign up</button>
                <button onClick={() => setMode('login')}>Sign in</button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(mode, e.currentTarget);
                }}
              >
                <label>
                  Username
                  <input
                    name="username"
                    required
                    pattern="[A-Za-z0-9_]{3,24}"
                    minLength={3}
                    maxLength={24}
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete="username"
                    title="3–24 letters, digits or underscores"
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete={
                      mode === 'signup' ? 'new-password' : 'current-password'
                    }
                  />
                </label>
                {mode === 'signup' && (
                  <small>
                    Use at least 12 characters. Save your password in your
                    password manager.
                  </small>
                )}
                <div className="account-actions">
                  <button disabled={busy}>
                    {mode === 'signup' ? 'Create account' : 'Sign in'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMode(null);
                      setError('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </>
        ))}
      {(error || failed) && (
        <p role="alert">
          {error || 'Could not load your profile. Reopen the menu to retry.'}
        </p>
      )}
    </section>
  );
}
