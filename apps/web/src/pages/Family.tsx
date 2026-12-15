import { useState } from 'react';
import { Link } from 'react-router';
import type { FamilyLink, ParentDashboard } from '@fledge/contracts';
import { useSession } from '../components/SessionProvider';
import { useFamily } from '../components/FamilyProvider';
import { ParentInvitations, ReviewInvitation } from '../components/FamilyInvitations';
import { GuidedBalance, GuidedLesson } from '../components/FamilyLesson';
import { GuidedPanel } from '../components/GuidedPractice';
import { BackLink, CourseHeading, ReadStatus, courseLink } from '../components/CourseControls';
import { Credit, usd, when } from '../components/PracticeDetails';
import { Button, ButtonLink, Card, Eyebrow } from '../components/ui';
import { Icon } from '../components/Icon';
import type { FamilyClient } from '../lib/family';

const card = 'min-w-0 p-5 sm:p-6';
const columns = 'mt-6 grid items-start gap-6 lg:grid-cols-3';

function Learners({ dashboard, client }: { dashboard: ParentDashboard; client: FamilyClient }) {
  const [selected, setSelected] = useState('');
  const guided = dashboard.guidedLearners ?? [];
  const count = guided.length + dashboard.linkedLearners.length;
  const pendingCount = dashboard.pendingRequests.length + guided.reduce((sum, l) => sum + l.pending + (l.historicalPending ? 1 : 0), 0);
  return <Card className={`${card} lg:col-span-2`}>
    <h2 className="text-title">{count ? 'Linked learners' : 'No learners linked yet'}</h2>
    {!count ? <p className="mt-3 text-body text-ink-soft">Choose limits together and share a private code. The learner reviews what you’ll see and decides whether to link. They can keep practising independently.</p> : <>
      <p className="mt-1 text-caption text-ink-soft" role="status">Pending requests: {pendingCount} · Separate balances in virtual USD · <Credit /></p>
      {guided.map(link => {
        const open = link.id === selected;
        return <section key={link.id} className="mt-4 border-t-2 border-line pt-4">
          <h3 data-contact className="text-body font-extrabold">{link.learner.email}</h3>
          <p className="text-caption">{open && 'Selected · '}Guided practice · {link.paused ? 'Purchases paused' : 'Purchases active'} · {link.pending} pending{link.historicalPending && ' · RAY lesson request waiting'}</p>
          <Button className="mt-3" variant={link.pending && !open ? 'primary' : 'secondary'} aria-expanded={open} onClick={() => setSelected(open ? '' : link.id)}>
            {open ? 'Close portfolio' : link.pending ? 'Review request' : 'View portfolio'}<span className="sr-only"> for {link.learner.email}</span>
          </Button>
          {open && <><GuidedPanel client={client} link={link} />{link.guided?.legacy && <details open={link.historicalPending}><summary className={courseLink}>Separate historical RAY lesson</summary><GuidedLesson client={client} link={link} /></details>}</>}
        </section>;
      })}
      {dashboard.linkedLearners.map(link => {
        const open = link.id === selected;
        const pending = dashboard.pendingRequests.find(r => r.linkId === link.id);
        return <section key={link.id} className="mt-4 border-t-2 border-line pt-4">
          <h3 data-contact className="text-body font-extrabold">{link.learner.email}</h3>
          <p className="text-caption text-ink-soft">Guided RAY · {link.limitPercent}% limit · {link.outcomeType === 'paper-buy' ? 'Buy recorded' : link.outcomeType === 'kept-cash' ? 'Kept cash' : link.request ? `Request ${link.request.status}` : 'Awaiting learner decision'}</p>
          {!open && <GuidedBalance value={link.portfolio} />}
          {pending && <p className="mt-3 text-caption text-learn-text">Requested: up to {usd(pending.request.maximumAmountUsd)} in RAY.{pending.projectedPortfolio && ` At that amount, ${usd(pending.projectedPortfolio.cashUsd)} cash would remain.`}</p>}
          <Button className="mt-4" variant={pending && !open ? 'primary' : 'secondary'} aria-expanded={open}
            onClick={() => setSelected(open ? '' : link.id)}>{open ? 'Close lesson' : pending ? 'Review request' : 'View lesson'}<span className="sr-only"> for {link.learner.email}</span></Button>
          {open && <GuidedLesson key={link.lessonVersion} client={client} link={link} />}
        </section>;
      })}
    </>}
    <p className="mt-5 text-caption text-ink-soft">Only the learner can confirm a trade. You can review the agreed portfolio and decide on exceptions. Their notebook, reasons, reflections and learning progress stay private.</p>
  </Card>;
}

function Archives({ links, client }: { links: FamilyLink[]; client: FamilyClient }) {
  const [selected, setSelected] = useState('');
  if (!links.length) return null;
  return <Card className={card}>
    <h2 className="text-title">Ended links</h2>
    <p className="mt-2 text-caption text-ink-soft">These links ended. Only you can read these lessons. Any unspent approval was cancelled.</p>
    {links.map(link => <section key={link.id} className="mt-4 border-t-2 border-line pt-3">
      <h3 className="text-body font-extrabold">{link.guided ? 'Guided practice' : 'RAY'} · Ended {when(link.endedAt!)}</h3>
      <p className="text-caption" data-contact>Former parent: {link.guardian.email}</p>
      {link.guided && <p>Your guided round is archived. <Link to="/portfolio" className={courseLink}>See history or start independent practice</Link></p>}
      {(!link.guided || link.guided.legacy) && <Button className="mt-3" variant="secondary" aria-expanded={selected === link.id}
        onClick={() => setSelected(selected === link.id ? '' : link.id)}>{selected === link.id ? 'Close archive' : 'Read archive'}</Button>
      }
      {selected === link.id && <GuidedLesson client={client} link={link} />}
    </section>)}
  </Card>;
}

function FamilyContent({ parent }: { parent: boolean }) {
  const { session } = useSession();
  const { client, overview, dashboard, profile, error, refreshing, refresh } = useFamily();
  if (session.status !== 'authenticated') return null;
  if (!client || !profile || !(parent ? dashboard : overview)) return <div className="mt-5"><ReadStatus error={error} reload={() => void refresh()} /></div>;
  const linked = overview?.asLearner[0];
  return <>
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
      <p className="text-caption text-ink-soft">Refresh to see changes made by the other person.</p>
      <Button variant="secondary" size="sm" disabled={refreshing} onClick={() => void refresh()}><Icon name="refresh" size={16} />{refreshing ? 'Checking…' : 'Refresh family'}</Button>
    </div>
    {parent && dashboard && <>
      {profile.lastLinkEndedAt && <p role="status" className="mt-4 text-caption">A link ended on {when(profile.lastLinkEndedAt)}. You no longer have access to that learner’s shared records.</p>}
      <div className={columns}>
        <Learners client={client} dashboard={dashboard} />
        <ParentInvitations client={client} canCreate={session.account.role === 'parent'} invitations={dashboard.openInvitations} historical={dashboard.linkedLearners} />
      </div>
    </>}
    {!parent && overview && <div className={columns}>
      <div className="min-w-0 space-y-6 lg:col-span-2">
        {linked?.guided && <Card className={card}>
          <h2 className="text-title">My guided practice</h2>
          <p className="mt-2 text-body" data-contact>Parent linked: <strong>{linked.guardian.email}</strong></p>
          <GuidedPanel key={linked.id} link={linked} client={client} />
        </Card>}
        {linked && (!linked.guided || linked.guided.legacy) && <Card className={card}>
          <h2 className="text-title">My guided RAY lesson</h2>
          <p className="mt-2 text-body" data-contact>Parent linked: <strong>{linked.guardian.email}</strong></p>
          <p className="mt-2 text-caption text-ink-soft">You started with $100 virtual USD, including $20 in RAY on December 5, 2026. At the next close you can make one final choice: buy more or keep the cash.</p>
          <GuidedLesson key={linked.id} client={client} link={linked} />
        </Card>}
        {!linked?.guided && <ReviewInvitation client={client} email={profile.email} upgrade={!!linked} />}
        <Archives client={client} links={overview.archived} />
      </div>
      <Card className={card} tone="learn">
        <h2 className="text-title">What stays private?</h2>
        <p className="mt-2 text-body">Your notebook, learning activity, XP, reflections and buy reasons stay private.</p>
        <p className="mt-3 text-caption">You can have one parent link. Your parent sees your email, agreed portfolio, recent trades, requests and shared messages. They can’t trade for you.</p>
        <ButtonLink className="mt-5" to="/portfolio" variant="secondary">My portfolio</ButtonLink>
        <div><Link to="/replay/guided/raydium" className={`${courseLink} mt-3`}>Try a separate historical exercise</Link></div>
        {profile.linkedLearners > 0 && <div><Link className={`${courseLink} mt-3`} to="/parent">Learners I guide</Link></div>}
      </Card>
    </div>}
  </>;
}

export function Family({ parent = false }: { parent?: boolean }) {
  const { session, refresh } = useSession();
  return <div className="[overflow-wrap:anywhere]">
    {session.status === 'authenticated' && <BackLink to="/account">Your account</BackLink>}
    <Eyebrow>Family practice</Eyebrow>
    <CourseHeading>{parent ? 'Parent dashboard' : 'Family & invitations'}</CourseHeading>
    <p className="mt-3 max-w-2xl text-body text-ink-soft">{parent
      ? 'Guide learners here while they make their own decisions. Follow their practice portfolio and review requests. All money is virtual. Markets and Portfolio are for your own practice.'
      : 'You decide what to practise. Agree on limits with a parent or continue independently. Only you confirm trades, using virtual USD.'}</p>
    {session.status === 'authenticated' ? <FamilyContent key={session.account.role} parent={parent} /> :
      session.status === 'unavailable' || session.status === 'restoring' ? <ReadStatus error={session.status === 'unavailable' ? session.message : undefined} reload={() => void refresh()} /> :
      <div className="mt-5">
        <p className="text-body">{session.status === 'expired' ? 'Your session ended. ' : ''}Sign in to check your family links.</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Link className="btn btn-primary" state={{ family: !parent }} to="/sign-in">Sign in</Link>
          <Link className={courseLink} state={{ family: !parent }} to="/sign-up">Create account</Link>
          <Link className={courseLink} to="/workspace">Browse as a guest</Link>
        </div>
      </div>}
  </div>;
}
