import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useSession } from '../components/SessionProvider';
import { useFamily } from '../components/FamilyProvider';
import { Icon } from '../components/Icon';
import { Button, Card, cx } from '../components/ui';
import { ApiError } from '../lib/api';
import { relationship } from '../lib/family';
import { authMessage, emailIssue, passwordIssue, type AccountRole, type AccountState, type AuthAction } from '../lib/auth';

const titles = {
  account: 'Your account',
  'sign-in': 'Sign in',
  'sign-up': 'Create an account',
  'forgot-password': 'Forgot your password?',
  'reset-password': 'Choose a new password'
};
type Page = keyof typeof titles;
const textLink = 'inline-flex min-h-11 items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2';
const errorText = 'mt-1 text-caption font-extrabold text-loss';

function StartingView({ role, onChange }: { role: AccountRole; onChange: (role: AccountRole) => void }) {
  return (
    <fieldset>
      <legend className="text-body font-extrabold">Starting view</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {(['teen', 'parent'] as const).map(option => (
          <label key={option} className={cx(
            'flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-control border-2 px-4 py-3 text-caption font-bold',
            role === option ? 'border-learn bg-learn-tint text-learn-text' : 'border-line bg-white text-ink'
          )}>
            <input type="radio" name="role" value={option} checked={role === option} onChange={() => onChange(option)} />
            {option === 'teen' ? 'Teen' : 'Parent'}
          </label>
        ))}
      </div>
      <p className="mt-2 text-caption text-ink-soft">Teen opens your account. Parent opens the parent dashboard and lets you invite learners. Both let you learn and practise trading for yourself. Switching doesn’t verify age or guardianship, create links or change existing access.</p>
    </fieldset>
  );
}

function AccountDetails({ account }: { account: AccountState }) {
  const { pending, submit } = useSession();
  const { profile, error: familyError, refresh } = useFamily();
  const [role, setRole] = useState(account.role);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { setRole(account.role); }, [account.role]);

  async function change(action: Extract<AuthAction, { type: 'role' | 'sign-out' }>) {
    if (pending) return;
    setMessage('');
    setError('');
    try {
      await submit(action);
      if (action.type === 'role') setMessage('Starting view saved.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      setError(authMessage(err, action.type));
    }
  }

  return (
    <div className="mt-5 space-y-5">
      <div>
        <p className="text-body font-extrabold">Signed in · {account.role === 'parent' ? 'Parent starting view' : 'Teen starting view'}</p>
        {profile && <p data-contact className="mt-1 break-all text-caption text-ink-soft">{profile.email}</p>}
      </div>
      <div className="rounded-control bg-learn-tint p-4 text-caption">
        <h2 className="text-body font-extrabold">Family links</h2>
        {profile ? <>
          <p role="status" className="mt-1">{relationship(profile, account.role)}.
            {profile.openInvitations ? ` Open invitations: ${profile.openInvitations}.` : ''}</p>
          <p className="mt-2">Solo trades affect only your portfolio. Your learning progress and notebook stay private. An accepted link shares a separate guided lesson and agreed contact details.</p>
        </> : <p role="status">{familyError || 'Checking family status…'}</p>}
        {familyError && <Button variant="secondary" size="sm" onClick={() => void refresh()}>Retry family status</Button>}
        <div className="mt-1 flex flex-wrap gap-x-4">
          <Link to="/family" className={textLink}>{profile?.hasParent ? 'My guided lesson' : 'Review an invitation'} <Icon name="arrow" size={14} /></Link>
          {(account.role === 'parent' || profile?.linkedLearners || profile?.openInvitations || profile?.lastLinkEndedAt) ? <Link to="/parent" className={textLink}>Parent dashboard <Icon name="arrow" size={14} /></Link> : null}
          {profile?.archivedLessons ? <Link to="/family" className={textLink}>Archived lessons ({profile.archivedLessons})</Link> : null}
        </div>
      </div>
      <form onSubmit={event => { event.preventDefault(); if (role !== account.role) void change({ type: 'role', role }); }}>
        <fieldset disabled={!!pending}>
          <StartingView role={role} onChange={next => { setRole(next); setMessage(''); setError(''); }} />
          <Button type="submit" className="mt-4 w-full" disabled={role === account.role || !!pending}>
            {pending === 'role' ? 'Saving…' : 'Save starting view'}
          </Button>
        </fieldset>
        <p role="status" className="mt-2 text-caption font-extrabold text-brand-text">{message}</p>
      </form>
      <p className="text-caption text-ink-soft">Solo practice, crypto missions, XP and course notes sync with your account. Intro lessons and reflections stay in this browser. Guest records stay separate.</p>
      {error && <p role="alert" className={errorText}>{error}</p>}
      <Button variant="secondary" className="w-full" disabled={!!pending} onClick={() => void change({ type: 'sign-out' })}>
        {pending === 'sign-out' ? 'Signing out…' : 'Sign out'}
      </Button>
    </div>
  );
}

function CredentialsForm({ page, resetToken }: { page: Exclude<Page, 'account'>; resetToken?: string | null }) {
  const { session, pending, submit } = useSession();
  const [role, setRole] = useState<AccountRole>('teen');
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState({ email: '', password: '', form: '' });
  const [requested, setRequested] = useState(false);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const reset = page === 'reset-password';
  const forgot = page === 'forgot-password';
  const register = page === 'sign-up';
  const signingIn = page === 'sign-in';
  const label = register ? 'Create account' : reset ? 'Reset password' : forgot ? 'Request reset link' : 'Sign in';
  const progress = register ? 'Creating account…' : reset ? 'Resetting…' : forgot ? 'Requesting…' : 'Signing in…';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = emailField.current?.value ?? '';
    const password = passwordField.current?.value ?? '';
    const emailError = reset ? '' : emailIssue(email);
    const passwordError = forgot ? '' : passwordIssue(password, !signingIn);
    setErrors({ email: emailError, password: passwordError, form: '' });
    if (emailError || passwordError) {
      (emailError ? emailField : passwordField).current?.focus();
      return;
    }
    setVisible(false);
    try {
      if (reset && resetToken) {
        await submit({ type: page, token: resetToken, password });
        if (window.location.pathname === location.pathname) void navigate('/sign-in', { replace: true, state: { passwordChanged: true } });
      } else if (forgot) {
        await submit({ type: page, email });
        setRequested(true);
      } else if (register) {
        await submit({ type: page, email, password, role });
      } else if (signingIn) {
        await submit({ type: page, email, password });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      setErrors({ email: '', password: '', form: authMessage(err, page) });
    }
  }

  return (
    <>
      {(signingIn || register) && <p className="mt-3 text-caption text-ink-soft">Use your own email and password. Guest practice and reflections stay in this browser and won’t be imported.</p>}
      {session.status === 'expired' && (signingIn || register) && (
        <p role="status" className="mt-3 text-body text-ink-soft">Your session ended. Sign in again to continue.</p>
      )}
      {signingIn && location.state?.passwordChanged === true && (
        <p role="status" className="mt-3 text-body text-brand-text">Password changed. Sign in with your new password.</p>
      )}
      {reset && !resetToken ? (
        <p role="alert" className="mt-3 text-body text-ink-soft">Open the link in your email or request a new one.</p>
      ) : requested ? (
        <p role="status" className="mt-3 text-body text-ink-soft">If there’s an account for that address, check your inbox for a reset link.</p>
      ) : (
        <form className="mt-5" noValidate onSubmit={onSubmit} aria-busy={!!pending}>
          <fieldset disabled={!!pending} className="min-w-0 space-y-4">
            {!reset && (
              <div>
                <label htmlFor="email" className="block text-body font-extrabold">Email</label>
                <input ref={emailField} id="email" name="email" className="field mt-2" type="email" autoComplete={forgot ? 'email' : 'username'}
                  autoCapitalize="none" spellCheck={false} required aria-invalid={!!errors.email} aria-describedby="email-error"
                  onInput={() => setErrors(current => ({ ...current, email: '', form: '' }))} />
                <p id="email-error" role="alert" className={errorText}>{errors.email}</p>
              </div>
            )}
            {!forgot && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <label htmlFor="password" className="text-body font-extrabold">{reset ? 'New password' : 'Password'}</label>
                  <Button variant="ghost" size="sm" aria-controls="password" aria-label={visible ? 'Hide password' : 'Show password'}
                    onClick={() => setVisible(value => !value)}>{visible ? 'Hide' : 'Show'}</Button>
                </div>
                <input ref={passwordField} className="field mt-1" type={visible ? 'text' : 'password'} id="password" name="password"
                  autoComplete={signingIn ? 'current-password' : 'new-password'} required spellCheck={false} autoCapitalize="none"
                  aria-invalid={!!errors.password} aria-describedby={signingIn ? 'password-error' : 'password-help password-error'}
                  onInput={() => setErrors(current => ({ ...current, password: '', form: '' }))} />
                {!signingIn && <p id="password-help" className="mt-2 text-caption text-ink-soft">Use 15 to 128 characters. Spaces are fine.</p>}
                <p id="password-error" role="alert" className={errorText}>{errors.password}</p>
              </div>
            )}
            {register && <StartingView role={role} onChange={setRole} />}
            {errors.form && <p role="alert" className={errorText}>{errors.form}</p>}
            <Button type="submit" className="w-full" disabled={!!pending}>
              {pending === page ? progress : label}
            </Button>
          </fieldset>
        </form>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4">
        {signingIn ? (
          <>
            <Link to="/sign-up" state={location.state} className={textLink}>Create an account</Link>
            <Link to="/forgot-password" className={textLink}>Forgot your password?</Link>
          </>
        ) : (
          <>
            <Link to="/sign-in" state={location.state} className={textLink}>{register ? 'Already have an account? Sign in' : 'Back to sign in'}</Link>
            {reset && <Link to="/forgot-password" className={textLink}>Request a new link</Link>}
          </>
        )}
      </div>
    </>
  );
}

export function Account({ page, resetToken }: { page: Page; resetToken?: string | null }) {
  const { session, refresh } = useSession();
  const { state } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const recovery = page === 'forgot-password' || page === 'reset-password';
  const title = titles[page];
  useEffect(() => {
    document.title = `${title} | Fledge`;
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  if (!recovery && page !== 'account' && session.status === 'authenticated') {
    const destination = state?.fromCourse === true ? '/learn/crypto' : state?.family === true ? '/family' : session.account.role === 'parent' ? '/parent' : '/account';
    return <Navigate to={destination} replace />;
  }
  if (page === 'account' && (session.status === 'signed-out' || session.status === 'expired')) return <Navigate to="/sign-in" replace />;

  return (
    <div className="mx-auto max-w-md">
      <Card className="p-6">
        <h1 ref={heading} tabIndex={-1} className="text-heading focus:outline-none">{title}</h1>
        {session.status === 'restoring' ? (
          <p role="status" className="mt-4 text-body text-ink-soft">Checking your sign-in…</p>
        ) : session.status === 'unavailable' ? (
          <div className="mt-4">
            <p role="alert" className="text-body text-ink-soft">{session.message}</p>
            <Button variant="secondary" className="mt-4" onClick={() => void refresh()}><Icon name="refresh" size={16} />Try again</Button>
          </div>
        ) : page === 'account' ? (
          session.status === 'authenticated' && <AccountDetails account={session.account} />
        ) : <CredentialsForm key={page} page={page} resetToken={resetToken} />}
      </Card>
      <Link to="/" className={cx(textLink, 'mt-4')}><Icon name="back" size={14} />Back to Workspace</Link>
    </div>
  );
}
