import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { forgotPassword, mapAuthError, resetPassword } from '../lib/auth';
import { Dropdown } from './Dropdown';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';
import { Button, Card } from './ui';

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md">
      <Card className="p-5 sm:p-7">
        <h1 className="text-heading">{title}</h1>
        <p className="mt-2 text-caption font-bold text-ink-soft">
          Your account keeps your practice progress and notes together. Reflection notes on this device stay on this
          device unless you save them to your account notebook.
        </p>
        {children}
      </Card>
    </div>
  );
}

function FieldError({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="mt-3 rounded-control border-2 border-line bg-surface px-4 py-3 text-caption font-bold text-ink" role="alert">
      {text}
    </p>
  );
}

export function SignInPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      await signIn(email.trim(), password);
      void navigate('/learn');
    } catch (err) {
      const mapped = mapAuthError(err);
      setError(`${mapped.title} ${mapped.message}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Sign in">
      <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
        <label className="block text-caption font-extrabold text-ink-soft" htmlFor="signin-email">
          Email
          <input id="signin-email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="block text-caption font-extrabold text-ink-soft" htmlFor="signin-password">
          Password
          <input id="signin-password" className="field mt-1" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        <FieldError text={error} />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
          <Icon name="arrow" size={16} />
        </Button>
      </form>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-caption">
        <Link to="/forgot-password" className="inline-flex min-h-9 items-center font-extrabold text-brand-text underline underline-offset-2">
          Forgot password?
        </Link>
        <Link to="/sign-up" className="inline-flex min-h-9 items-center font-extrabold text-brand-text underline underline-offset-2">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

export function SignUpPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'teen' | 'parent'>('teen');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      await signUp(email.trim(), password, role);
      void navigate('/learn');
    } catch (err) {
      const mapped = mapAuthError(err);
      setError(`${mapped.title} ${mapped.message}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Create an account">
      <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
        <label className="block text-caption font-extrabold text-ink-soft" htmlFor="signup-email">
          Email
          <input id="signup-email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="block text-caption font-extrabold text-ink-soft" htmlFor="signup-password">
          Password
          <input id="signup-password" className="field mt-1" type="password" autoComplete="new-password" required minLength={15} value={password} onChange={e => setPassword(e.target.value)} />
          <span className="mt-1 block font-bold text-ink-muted">At least 15 characters.</span>
        </label>
        <div>
          <label className="text-caption font-extrabold text-ink-soft" htmlFor="signup-role">
            I am a…
          </label>
          <Dropdown
            id="signup-role"
            className="mt-1"
            ariaLabel="I am a"
            value={role}
            onChange={v => setRole(v as 'teen' | 'parent')}
            options={[
              { value: 'teen', label: 'Teen learner' },
              { value: 'parent', label: 'Parent' }
            ]}
          />
        </div>
        <FieldError text={error} />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Creating account…' : 'Create account'}
          <Icon name="arrow" size={16} />
        </Button>
      </form>
      <p className="mt-4 text-caption">
        Already have an account?{' '}
        <Link to="/sign-in" className="inline-flex min-h-9 items-center font-extrabold text-brand-text underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setDone('');
    setPending(true);
    try {
      const res = await forgotPassword(email.trim());
      setDone(res.message);
    } catch (err) {
      const mapped = mapAuthError(err);
      setError(`${mapped.title} ${mapped.message}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Reset your password">
      <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
        <label className="block text-caption font-extrabold text-ink-soft" htmlFor="forgot-email">
          Email
          <input id="forgot-email" className="field mt-1" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <FieldError text={error} />
        {done && (
          <p className="mt-3 rounded-control border-2 border-brand bg-brand-tint px-4 py-3 text-caption font-bold text-brand-text" role="status">
            {done}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Sending…' : 'Send reset email'}
        </Button>
      </form>
      <p className="mt-4 text-caption">
        <Link to="/sign-in" className="inline-flex min-h-9 items-center font-extrabold text-brand-text underline underline-offset-2">
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}

function tokenFromUrl(): string {
  const hash = window.location.hash.replace(/^#/, '');
  const fromHash = new URLSearchParams(hash).get('token');
  if (fromHash) return fromHash;
  return new URLSearchParams(window.location.search).get('token') ?? '';
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => tokenFromUrl());
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      await resetPassword(token.trim(), password);
      setDone(true);
    } catch (err) {
      const mapped = mapAuthError(err);
      setError(`${mapped.title} ${mapped.message}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Set a new password">
      {done ? (
        <div className="mt-5">
          <p className="rounded-control border-2 border-brand bg-brand-tint px-4 py-3 text-caption font-bold text-brand-text" role="status">
            Password changed. Sign in with your new password.
          </p>
          <Button type="button" className="mt-4 w-full" onClick={() => void navigate('/sign-in')}>
            Go to sign in
          </Button>
        </div>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
          <label className="block text-caption font-extrabold text-ink-soft" htmlFor="reset-token">
            Reset code from your email
            <input id="reset-token" className="field mt-1" type="text" autoComplete="off" required value={token} onChange={e => setToken(e.target.value)} />
          </label>
          <label className="block text-caption font-extrabold text-ink-soft" htmlFor="reset-password">
            New password
            <input id="reset-password" className="field mt-1" type="password" autoComplete="new-password" required minLength={15} value={password} onChange={e => setPassword(e.target.value)} />
            <span className="mt-1 block font-bold text-ink-muted">At least 15 characters.</span>
          </label>
          <FieldError text={error} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? 'Saving…' : 'Set new password'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
