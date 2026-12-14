import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchMe, signIn as apiSignIn, signOut as apiSignOut, signUp as apiSignUp, type AccountState } from '../lib/auth';

interface AuthContextValue {
  account: AccountState | null;
  status: 'loading' | 'signedout' | 'signedin';
  signIn: (email: string, password: string) => Promise<AccountState>;
  signUp: (email: string, password: string, role: 'teen' | 'parent') => Promise<AccountState>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      account: null,
      status: 'signedout',
      signIn: async () => { throw new Error('AuthProvider missing'); },
      signUp: async () => { throw new Error('AuthProvider missing'); },
      signOut: async () => undefined,
      refresh: async () => undefined
    };
  }
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountState | null>(null);
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');

  const refresh = useCallback(async () => {
    const me = await fetchMe();
    setAccount(me);
    setStatus(me ? 'signedin' : 'signedout');
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    const state = await apiSignIn(email, password);
    setAccount(state);
    setStatus('signedin');
    return state;
  }, []);

  const signUp = useCallback(async (email: string, password: string, role: 'teen' | 'parent') => {
    const state = await apiSignUp(email, password, role);
    setAccount(state);
    setStatus('signedin');
    return state;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiSignOut();
    } finally {
      setAccount(null);
      setStatus('signedout');
    }
  }, []);

  return <AuthContext.Provider value={{ account, status, signIn, signUp, signOut, refresh }}>{children}</AuthContext.Provider>;
}
