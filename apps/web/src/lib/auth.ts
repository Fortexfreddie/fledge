import type { AccountRole, AccountState } from '../../../../packages/contracts/src/index.ts';
import { ApiError, isOpaqueId, isRecord, requestJson, type AccountScope } from './api.ts';

export type { AccountRole, AccountState };

// The web workspace has no runtime dependency on Zod. Match accountStateSchema strictly.
export function parseAccount(value: unknown): AccountState {
  if (!isRecord(value) || Object.keys(value).length !== 4 || value.contractVersion !== '1' ||
      !isOpaqueId(value.accountId) || (value.activeRoundId !== null && !isOpaqueId(value.activeRoundId)) ||
      (value.role !== 'teen' && value.role !== 'parent')) throw new Error('Invalid account response.');
  return { contractVersion: '1', accountId: value.accountId, activeRoundId: value.activeRoundId, role: value.role };
}

export function passwordIssue(password: string, creating: boolean) {
  if (!password) return 'Enter your password.';
  if (password.length > 128) return 'Use a shorter password. The limit is 128 characters, and some symbols count twice.';
  if (creating && [...password].length < 15) return 'Use at least 15 characters. A few words together can help.';
  return '';
}

export function emailIssue(email: string) {
  const address = email.trim().toLowerCase();
  if (!address) return 'Enter your email address.';
  if (address.length > 254 || !/^(?!\.)(?!.*\.\.)[a-z0-9_'+.-]*[a-z0-9_+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(address)) {
    return 'Enter a valid email address.';
  }
  return '';
}

export type AuthAction =
  | { type: 'sign-up'; email: string; password: string; role: AccountRole }
  | { type: 'sign-in'; email: string; password: string }
  | { type: 'sign-out' }
  | { type: 'role'; role: AccountRole }
  | { type: 'forgot-password'; email: string }
  | { type: 'reset-password'; token: string; password: string };

const authPath = '/api/v1/auth/';

export function fetchSession(signal: AbortSignal) {
  return requestJson(`${authPath}me`, parseAccount, { status: 200, signal });
}

export function submitAuth(action: AuthAction, signal: AbortSignal, scope?: AccountScope): Promise<AccountState | void> {
  const path = authPath + action.type;
  const post = { method: 'POST', signal } as const;
  switch (action.type) {
    case 'sign-in':
    case 'sign-up': {
      const body = { email: action.email.trim().toLowerCase(), password: action.password,
        ...(action.type === 'sign-up' && { role: action.role }) };
      return requestJson(path, parseAccount, { ...post, body, status: action.type === 'sign-in' ? 200 : 201 });
    }
    case 'role':
      return requestJson(`${authPath}me`, parseAccount, { method: 'PATCH', signal, scope, body: { role: action.role }, status: 200 });
    case 'sign-out':
      return requestJson(path, () => undefined, { ...post, body: {}, status: 204, scope });
    case 'forgot-password':
      return requestJson(path, value => {
        if (!isRecord(value) || Object.keys(value).length !== 1 || typeof value.message !== 'string' || !value.message.trim()) {
          throw new Error('Invalid recovery response.');
        }
      }, { ...post, body: { email: action.email.trim().toLowerCase() }, status: 202 });
    case 'reset-password':
      return requestJson(path, () => undefined, { ...post, body: { token: action.token, password: action.password }, status: 204 });
  }
}

/** Called before BrowserRouter can retain the fragment in its location. */
export function takeResetToken() {
  if (!/^\/reset(?:-password)?\/?$/.test(location.pathname) || !location.hash) return null;
  const tokens = new URLSearchParams(location.hash.slice(1)).getAll('token');
  history.replaceState(history.state, '', location.pathname + location.search);
  return tokens.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(tokens[0]!) ? tokens[0]! : null;
}

export function authMessage(error: unknown, action?: AuthAction['type']): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS': return 'The email or password is incorrect. Check both and try again.';
      case 'ACCOUNT_UNAVAILABLE': return 'We couldn’t create an account with those details. Try signing in instead.';
      case 'AUTH_RECOVERY_UNAVAILABLE': return 'Password recovery is unavailable right now. Please try again later.';
      case 'INVALID_RESET_TOKEN': return 'This reset link is invalid or has expired. Request a new link.';
      case 'AUTH_REQUIRED': return 'Your browser couldn’t use this session. Check your cookies and try again.';
      case 'COOKIE_UNCONFIRMED': return 'We couldn’t restore your sign-in. Allow cookies for Fledge and try signing in again.';
      case 'RATE_LIMITED': return 'Too many attempts. Wait a while before trying again.';
      case 'ORIGIN_NOT_ALLOWED':
      case 'CSRF_REJECTED': return 'This address isn’t approved for account changes. Open Fledge at its usual address.';
      case 'VALIDATION_ERROR':
      case 'INVALID_REQUEST': return 'Check the details you entered and try again.';
    }
    if (error.uncertain) {
      switch (action) {
        case 'sign-up': return 'We couldn’t confirm account creation. Try signing in before registering again.';
        case 'sign-out': return 'We couldn’t confirm sign-out. Check your account before leaving this device.';
        case 'role': return 'We couldn’t confirm the change. Check your saved starting view before trying again.';
        case 'forgot-password': return 'We couldn’t confirm the request. Check your inbox before trying again.';
        case 'reset-password': return 'We couldn’t confirm the reset. Try signing in with your new password.';
        default: return 'We couldn’t confirm sign-in. Check your connection and try again.';
      }
    }
    if (error.code === 'INVALID_RESPONSE') return 'Fledge couldn’t read the account response. Try again later.';
  }
  return 'We couldn’t reach the account service. Check your connection and try again.';
}

export async function fetchMe(signal = new AbortController().signal): Promise<AccountState | null> {
  try {
    return await fetchSession(signal);
  } catch {
    return null;
  }
}

export async function signIn(email: string, password: string, signal = new AbortController().signal): Promise<AccountState> {
  return (await submitAuth({ type: 'sign-in', email, password }, signal)) as AccountState;
}

export async function signUp(email: string, password: string, role: AccountRole, signal = new AbortController().signal): Promise<AccountState> {
  return (await submitAuth({ type: 'sign-up', email, password, role }, signal)) as AccountState;
}

export async function signOut(signal = new AbortController().signal): Promise<void> {
  await submitAuth({ type: 'sign-out' }, signal);
}

export function forgotPassword(email: string, signal = new AbortController().signal): Promise<{ message: string }> {
  return requestJson(`${authPath}forgot-password`, value => {
    if (!isRecord(value) || Object.keys(value).length !== 1 || typeof value.message !== 'string' || !value.message.trim()) {
      throw new Error('Invalid recovery response.');
    }
    return { message: value.message };
  }, { method: 'POST', signal, body: { email: email.trim().toLowerCase() }, status: 202 });
}

export async function resetPassword(token: string, password: string, signal = new AbortController().signal): Promise<void> {
  await submitAuth({ type: 'reset-password', token, password }, signal);
}

export function mapAuthError(error: unknown): { title: string; message: string } {
  return { title: 'Could not complete that request.', message: authMessage(error) };
}
