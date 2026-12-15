import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../lib/api';
import { authMessage } from '../lib/auth';
import { relationship } from '../lib/family';
import { useFamily } from './FamilyProvider';
import { useSession } from './SessionProvider';
import { Button, ButtonLink } from './ui';
import { Icon } from './Icon';

const row = 'flex min-h-11 items-center justify-between gap-2 rounded-chip px-2 font-extrabold text-brand-text hover:bg-brand-tint';

export function AccountControl() {
  const { session, pending, refresh, submit } = useSession();
  const family = useFamily();
  const { key } = useLocation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const region = useRef<HTMLDivElement>(null);
  const signedIn = session.status === 'authenticated';
  const role = signedIn ? session.account.role : undefined;
  const roleLabel = role === 'parent' ? 'Parent' : 'Teen';
  const status = family.profile && role ? relationship(family.profile, role) : family.error ? 'Links unavailable' : 'Checking links…';
  const title = signedIn ? `Signed in · ${roleLabel}` : session.status === 'expired' ? 'Session ended' :
    session.status === 'restoring' ? 'Checking sign-in…' : session.status === 'unavailable' ? 'Status unavailable' : 'Guest';
  const detail = signedIn ? status : session.status === 'unavailable' ? 'Check account' : session.status === 'restoring' ? '' : 'Sign in';
  // One compact line in the navbar, in EVERY session state; the full
  // title/status live in the dropdown (and the button's aria-label). A wide
  // trigger ("Signed in · Teen" two-line, or "Status unavailable" at 160px)
  // pushed the header controls onto a second row whenever it appeared.
  const triggerLabel = signedIn ? roleLabel :
    session.status === 'expired' ? 'Ended' :
    session.status === 'restoring' ? 'Checking…' :
    session.status === 'unavailable' ? 'Unavailable' : 'Guest';

  useEffect(() => { setOpen(false); setError(''); }, [key, session.status]);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (!region.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('focusin', close); };
  }, [open]);

  async function signOut() {
    setError('');
    try { await submit({ type: 'sign-out' }); }
    catch (err) {
      if (!(err instanceof ApiError && err.code === 'CANCELLED')) setError(authMessage(err, 'sign-out'));
    }
  }

  return <div ref={region} className="relative min-w-0" onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button type="button" ref={trigger} aria-expanded={open} aria-controls="account-options" aria-label={`Account: ${title}${signedIn ? ' view' : ''}. ${detail}`}
      className="flex h-11 max-w-[min(100%,8.5rem)] items-center gap-1 whitespace-nowrap rounded-control border-2 border-brand bg-brand-tint px-2 text-left text-caption font-extrabold text-brand-ink hover:bg-surface"
      onClick={() => setOpen(!open)}>
      <span aria-live="polite" aria-atomic="true" className="truncate">{triggerLabel}</span>
      <Icon name="caret" size={14} className={open ? '-rotate-90 shrink-0' : 'rotate-90 shrink-0'} />
    </button>
    <div hidden={!open} id="account-options" className="card absolute right-0 top-full z-50 mt-3 max-h-[65dvh] w-[min(19rem,calc(100vw-2rem))] overflow-y-auto p-4 text-body [overflow-wrap:anywhere]">
      <p className="px-2 text-caption text-ink-soft">{title}{signedIn && ' view'}</p>
      {signedIn ? <>
        <p className="mt-1 px-2 text-caption" role="status">{status}{family.profile?.openInvitations ? ` · Open invitations: ${family.profile.openInvitations}` : ''}</p>
        {role === 'parent' && <p className="my-2 px-2 text-caption text-ink-soft">Markets and Portfolio are yours. Use the parent dashboard to invite or guide learners.</p>}
        <Link className={row} to="/account">Your account <Icon name="caret" size={16} /></Link>
        {(session.account.role === 'parent' || family.profile?.linkedLearners || family.profile?.openInvitations || family.profile?.lastLinkEndedAt) ?
          <Link className={row} to="/parent">Parent dashboard <Icon name="caret" size={16} /></Link> : null}
        <Link className={row} to="/family">Family &amp; invitations <Icon name="caret" size={16} /></Link>
        {family.error && <Button variant="ghost" onClick={() => void family.refresh()}>Retry family status</Button>}
        <Button className="mt-2 w-full" variant="secondary" disabled={!!pending} onClick={() => void signOut()}>{pending === 'sign-out' ? 'Signing out…' : 'Sign out'}</Button>
        {error && <p role="alert" className="mt-3 text-caption text-loss">{error}</p>}
      </> : session.status === 'unavailable' ? <>
        <p role="alert" className="mt-2 text-caption">{session.message}</p>
        <Button className="mt-3 w-full" onClick={() => void refresh()}>Check sign-in</Button>
      </> : session.status !== 'restoring' && <>
        <p className="mt-1 px-2 text-caption text-ink-soft">{session.status === 'expired' ? 'Sign in again to open your account.' : 'Guest practice and reflections stay in this browser. Signing in keeps them separate.'}</p>
        <ButtonLink to="/sign-in" className="mt-4 w-full">Sign in</ButtonLink>
        <ButtonLink to="/sign-up" variant="secondary" className="mt-4 w-full">Create account</ButtonLink>
      </>}
    </div>
  </div>;
}
