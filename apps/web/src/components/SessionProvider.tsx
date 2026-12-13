import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createSessionStore } from '../lib/session';

const SessionContext = createContext<ReturnType<typeof createSessionStore> | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createSessionStore);
  useEffect(store.connect, [store]);
  return <SessionContext value={store}>{children}</SessionContext>;
}

export function useSession() {
  const store = useContext(SessionContext);
  if (!store) throw new Error('SessionProvider is required.');
  const snapshot = useSyncExternalStore(store.subscribe, store.read);
  return { ...snapshot, refresh: store.refresh, submit: store.submit, openGuestNotebook: store.openGuestNotebook };
}
