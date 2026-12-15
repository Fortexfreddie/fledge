import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { familyClient, familyError, type FamilyPage, type FamilyRead } from '../lib/family';
import { useSession } from './SessionProvider';

function useFamilyState() {
  const { session } = useSession();
  const scope = session.status === 'authenticated' ? session.scope : undefined;
  const role = session.status === 'authenticated' ? session.account.role : undefined;
  const { pathname } = useLocation();
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  const page: FamilyPage = path === '/family' ? 'family' : path === '/parent' ? 'parent' : 'summary';
  const accountPage = path === '/account';
  const client = useMemo(() => scope && familyClient(scope), [scope]);
  const [selection, select] = useState<{ client: typeof client; roundId: string; asset: string; amount: string; approvalId: string }>();
  const view = useMemo(() => ({ client, page, role, accountPage }), [client, page, role, accountPage]);
  const [state, setState] = useState<{ view: typeof view; data?: FamilyRead; error?: string; refreshing?: boolean }>();
  const channel = useRef<BroadcastChannel | null>(null);
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async (invalidate = false, force = false) => {
    if (!view.client || scope?.signal.aborted) return;
    if (active.current && !invalidate && !force) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState(s => ({ view, refreshing: true, data: !invalidate && s?.view === view ? s.data : undefined }));
    try {
      const data = await view.client.read(view.page, controller.signal);
      if (!controller.signal.aborted) setState({ view, data });
    } catch (error) {
      if (!controller.signal.aborted) setState({ view, error: familyError(error) });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [scope, view]);

  useEffect(() => {
    if (!scope) return;
    let mounted = true;
    const visible = () => { if (!document.hidden) void load(); };
    const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fledge.family') : null;
    channel.current = bus;
    if (bus) bus.onmessage = () => void load(true);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    queueMicrotask(() => { if (mounted) void load(); });
    return () => {
      mounted = false;
      active.current?.abort();
      active.current = null;
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
      channel.current = null;
      bus?.close();
    };
  }, [load, scope]);

  const current = state?.view === view ? state : undefined;
  const data = current?.data;
  useEffect(() => {
    if (!data) return;
    const expiry = data.profile.nextExpiry ? Date.parse(data.profile.nextExpiry) - Date.now() : Infinity;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void load();
    }, expiry > 0 ? Math.min(expiry + 50, 60000) : 60000);
    return () => window.clearTimeout(timer);
  }, [data, load]);

  // This ref always points to the current route, even if the initiating form
  // unmounted while its mutation was in flight. Never broadcast personal data.
  const reload = useRef(load);
  useEffect(() => { reload.current = load; }, [load]);
  const changed = useCallback((clear = true) => {
    if (scope?.signal.aborted) return;
    channel.current?.postMessage('changed');
    return reload.current(clear, true);
  }, [scope]);
  return { client, ...data, error: current?.error, refreshing: !!current?.refreshing, refresh: load, changed,
    selection: client && selection?.client === client ? selection : undefined,
    choose: (roundId: string, asset: string, amount: string, approvalId: string) => select({ client, roundId, asset, amount, approvalId }),
    clearSelection: () => select(undefined) };
}

const FamilyContext = createContext<ReturnType<typeof useFamilyState> | null>(null);
export function FamilyProvider({ children }: { children: ReactNode }) {
  const state = useFamilyState();
  return <FamilyContext value={state}>{children}</FamilyContext>;
}
export function useFamily() {
  const value = useContext(FamilyContext);
  if (!value) throw new Error('FamilyProvider required.');
  return value;
}
