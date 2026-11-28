import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { ApiError, api, setAuth } from './api';
import { loadToken, saveToken } from './token-store';
import type { Me, Session } from './types';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'offline';

interface SessionValue {
  status: Status;
  user: Me | null;
  /** Save a token returned by /auth/guest, /auth/login or /auth/demo. */
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * Who is using the app. On launch: read the token from the phone, ask the API
 * who it belongs to. No token (or a revoked one) = the welcome screen.
 * If the server can't be reached we keep the token and show "offline" instead
 * of signing the person out.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<Me | null>(null);

  const refresh = useCallback(async () => {
    const token = await loadToken();
    if (!token) {
      setAuth(null);
      setUser(null);
      setStatus('signedOut');
      return;
    }
    setAuth({ token, userId: user?.id ?? 0 });
    try {
      const me = await api.me();
      setAuth({ token, userId: me.id });
      setUser(me);
      setStatus('signedIn');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await saveToken(null);
        setAuth(null);
        setUser(null);
        setStatus('signedOut');
      } else {
        setStatus('offline');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = useCallback(async (session: Session) => {
    await saveToken(session.token);
    setAuth({ token: session.token, userId: session.user.id });
    setUser(session.user);
    setStatus('signedIn');
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // signing out locally is enough
    }
    await saveToken(null);
    setAuth(null);
    setUser(null);
    setStatus('signedOut');
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signOut, refresh }), [status, user, signIn, signOut, refresh]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
