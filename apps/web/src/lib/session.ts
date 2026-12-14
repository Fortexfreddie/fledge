import { ApiError, type AccountScope } from './api.ts';
import { authMessage, fetchSession, submitAuth, type AccountState, type AuthAction } from './auth.ts';

export type Session =
  | { status: 'restoring' | 'signed-out' | 'expired' }
  | { status: 'unavailable'; message: string; guestStorage: boolean }
  | { status: 'authenticated'; account: AccountState; scope: AccountScope };

interface Snapshot {
  session: Session;
  pending: AuthAction['type'] | null;
}

/** One store per mounted app. No account, cookie or password is persisted here. */
export function createSessionStore() {
  let snapshot: Snapshot = { session: { status: 'restoring' }, pending: null };
  const listeners = new Set<() => void>();
  let owner: AbortController | undefined;
  let operation: AbortController | undefined;
  let lookup: Promise<void> | undefined;
  let previouslySignedIn = false;
  let notifyTabs = (_change: 'identity' | 'role' | 'logout') => {};

  function publish(session: Session, pending: Snapshot['pending'] = snapshot.pending) {
    if (session.status !== 'authenticated') {
      owner?.abort();
      owner = undefined;
    }
    snapshot = { session, pending };
    listeners.forEach(listener => listener());
  }

  function accept(account: AccountState) {
    previouslySignedIn = true;
    const current = snapshot.session;
    if (current.status === 'authenticated' && current.account.accountId === account.accountId) {
      publish({ ...current, account });
      return;
    }
    owner?.abort();
    owner = new AbortController();
    const { signal } = owner;
    const scope = {
      accountId: account.accountId,
      signal,
      expire() {
        if (signal.aborted) return;
        operation?.abort();
        publish({ status: 'expired' }, null);
      }
    };
    publish({ status: 'authenticated', account, scope });
  }

  async function check(signal: AbortSignal, failureMessage?: string, expectedId?: string) {
    // A failed recheck can preserve a known guest notebook, but must never
    // turn an unconfirmed identity (including a pending sign-in) into a guest.
    const { session, pending } = snapshot;
    const guestStorage = !pending && (session.status === 'signed-out' || (session.status === 'unavailable' && session.guestStorage));
    if (session.status === 'unavailable') publish({ status: 'restoring' });
    try {
      const account = await fetchSession(signal);
      if (signal.aborted) return;
      if (expectedId && expectedId !== account.accountId) {
        publish({ status: 'unavailable', guestStorage: false, message: 'The account changed during sign-in. Check which account is open before continuing.' });
      } else {
        accept(account);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && error.status === 401 && error.code === 'AUTH_REQUIRED') {
        publish({ status: previouslySignedIn ? 'expired' : 'signed-out' });
      } else {
        publish({ status: 'unavailable', guestStorage, message: failureMessage ?? authMessage(error) });
      }
    }
  }

  function refresh() {
    if (snapshot.pending) return;
    if (lookup) return lookup;
    const controller = new AbortController();
    operation = controller;
    lookup = check(controller.signal).finally(() => {
      if (operation === controller) lookup = undefined;
    });
    return lookup;
  }

  function invalidate() {
    operation?.abort();
    lookup = undefined;
    publish({ status: 'restoring' }, null);
    return refresh();
  }

  async function submit(action: AuthAction) {
    const { session, pending } = snapshot;
    const privateChange = action.type === 'role' || action.type === 'sign-out';
    if (pending || (privateChange && session.status !== 'authenticated') ||
        ((action.type === 'sign-in' || action.type === 'sign-up') && session.status !== 'signed-out' && session.status !== 'expired')) {
      throw new ApiError(0, 'CANCELLED', 'Action unavailable.');
    }
    operation?.abort();
    lookup = undefined;
    const controller = new AbortController();
    operation = controller;
    const { signal } = controller;
    const change = action.type === 'role' ? 'role' : 'identity';
    publish(session, action.type);
    try {
      // Another tab may have replaced the cookie while this page was inactive.
      if (privateChange && session.status === 'authenticated') {
        await check(signal, action.type === 'sign-out' ? 'We couldn’t check your account. You may still be signed in. Try again before leaving this device.' : undefined);
        if (session.scope.signal.aborted) throw new ApiError(0, 'CANCELLED', 'The account changed.');
      }
      const result = await submitAuth(action, signal, session.status === 'authenticated' ? session.scope : undefined);
      signal.throwIfAborted();
      if (action.type === 'forgot-password') return;
      if (action.type === 'sign-out' || action.type === 'reset-password') {
        previouslySignedIn = false;
        publish({ status: 'signed-out' });
      } else if (result && action.type === 'role') {
        if (session.status !== 'authenticated' || result.accountId !== session.account.accountId || result.role !== action.role) {
          throw new ApiError(200, 'INVALID_RESPONSE', 'Unexpected account.', undefined, true);
        }
        accept(result);
      } else if (result) {
        // A successful POST alone doesn't establish that the browser accepted the cookie.
        notifyTabs(change);
        await check(signal, undefined, result.accountId);
        signal.throwIfAborted();
        if (snapshot.session.status !== 'authenticated') {
          throw new ApiError(0, 'COOKIE_UNCONFIRMED', 'Session not restored.');
        }
        return;
      }
      notifyTabs(action.type === 'sign-out' ? 'logout' : change);
    } catch (error) {
      if (!signal.aborted && error instanceof ApiError && error.uncertain && action.type !== 'forgot-password') {
        // Never replay a password or guess whether a write committed.
        await check(signal, authMessage(error, action.type));
        if (!signal.aborted) notifyTabs(change);
      }
      throw error;
    } finally {
      if (operation === controller) publish(snapshot.session, null);
    }
  }

  function connect() {
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fledge.session') : null;
    notifyTabs = change => channel?.postMessage(change);
    if (channel) channel.onmessage = event => {
      if (event.data === 'role') return refresh();
      if (event.data === 'logout') previouslySignedIn = false;
      return invalidate();
    };
    const onFocus = () => { if (!document.hidden) void refresh(); };
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) void invalidate(); };
    const onHide = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      operation?.abort();
      lookup = undefined;
      publish({ status: 'restoring' }, null);
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    // The cookie is HttpOnly and /me doesn't expose an expiry. Recheck visible
    // signed-in tabs only; don't keep retrying guests, expired sessions or outages.
    const timer = window.setInterval(() => {
      if (snapshot.session.status === 'authenticated') onFocus();
    }, 60000);
    void refresh();
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.clearInterval(timer);
      notifyTabs = () => {};
      channel?.close();
      // StrictMode reconnects immediately. Share its first lookup instead of sending two.
      queueMicrotask(() => {
        if (listeners.size === 0) {
          operation?.abort();
          owner?.abort();
        }
      });
    };
  }

  return {
    connect, refresh, submit,
    openGuestNotebook() {
      const { session, pending } = snapshot;
      if (session.status === 'unavailable' && !pending) publish({ ...session, guestStorage: true });
    },
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }
  };
}
