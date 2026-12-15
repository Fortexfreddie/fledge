import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { changeTimeZone, getCatalog, type LearningHome } from '../lib/learningApi';
import { useCourse, useLearningCommand, useLearningRead } from '../components/CourseProvider';
import { CommandError, courseLink, ReadStatus, StartButton } from '../components/CourseControls';
import { nextStep } from '../components/LessonCard';
import { Icon } from '../components/Icon';
import { Button, ButtonLink, Card, Chip, Eyebrow } from '../components/ui';

function AccountProgress({ home }: { home: LearningHome }) {
  const { scope } = useCourse();
  const { run, locked, failure } = useLearningCommand();
  const [zone, setZone] = useState(home.timeZone);
  return <Card className="min-w-0 p-5">
    <h2 className="text-title">Saved to your account</h2>
    <p className="mt-2 font-extrabold">{home.completedMissionIds.length} of {home.timeline.length} missions complete overall</p>
    <p className="mt-2 text-caption text-ink-soft">Finish each check to complete a mission. Your {home.totalXp} XP are points for correct answers across all courses and reviews. Retrying costs nothing.</p>
    <Link to="/your-space" className={courseLink}>Private notebook · {home.notebookCount} course notes</Link>
    {home.wins.map(w => <p className="text-caption font-bold" key={w.id}>Earned: {w.title}</p>)}
    <h3 className="mt-3 border-t-2 border-line pt-3 font-extrabold">Remember it later</h3>
    {home.dueReviews.length ? home.dueReviews.map(review => <div key={review.missionId} className="mt-3">
      <p className="mb-2 text-caption">Due {review.dueLocalDate} · {home.timeline.find(m => m.missionId === review.missionId)?.title}</p>
      <StartButton secondary input={{ contractVersion: '1', kind: 'review', missionId: review.missionId }}>Try review {review.stage}</StartButton>
    </div>) : <p className="my-2 text-caption text-ink-soft">No reviews due. After a mission, a different example will be ready the next day.</p>}
    {home.quickChallengeAvailable && <StartButton secondary input={{ contractVersion: '1', kind: 'quick' }}>Quick practice</StartButton>}
    {!home.quickChallengeAvailable && !home.dueReviews.length && home.completedMissionIds.length > 0 && <p className="text-caption">No fresh quick question available today.</p>}
    <details><summary className={courseLink}>Review dates · {home.timeZone}</summary>
      <p className="mb-2 text-caption">Your learning time zone is fixed after the first completed activity. Missed days never cost points.</p>
      {!home.timeZoneLocked && scope && <><label className="text-caption font-bold">Time zone<select className="field mb-2" value={zone} onChange={e => setZone(e.target.value)}>
        {[...new Set(['UTC', home.timeZone, ...Intl.supportedValuesOf('timeZone')])].map(z => <option key={z}>{z}</option>)}
      </select></label><Button variant="secondary" disabled={locked || zone === home.timeZone} onClick={() => void run(changeTimeZone(scope, zone), () => undefined)}>Save time zone</Button><CommandError failure={failure} /></>}
    </details>
  </Card>;
}

export function Learn({ crypto = false }: { crypto?: boolean }) {
  const { home, scope, error, reload } = useCourse();
  const catalog = useLearningRead(getCatalog);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!catalog.data) return;
    document.title = 'Learn | Fledge';
    heading.current?.focus({ preventScroll: true });
  }, [catalog.data]);
  if (!catalog.data) return <ReadStatus {...catalog} />;
  const next = nextStep(catalog.data, home);
  return <div className="[overflow-wrap:anywhere]">
    <h1 className="text-heading focus:outline-none" ref={heading} tabIndex={-1}>Learn at your pace</h1>
    <div className="mt-5 grid items-start gap-5 lg:grid-cols-3">
      <div className="contents lg:col-span-2 lg:block lg:min-w-0 lg:space-y-5">
        <Card tone="learn" className="flex items-center gap-4 p-5 sm:p-6">
          {scope && !home ? <ReadStatus error={error} reload={reload} /> : <>
            <div className="min-w-0 flex-1">
              <Eyebrow tone="learn">{next.course.title}</Eyebrow>
              <h2 className="mt-2 text-title">{next.title}</h2>
              <p className="mt-2 max-w-prose text-body">{next.detail}</p>
              <ButtonLink className="mt-4" to={next.to}>{next.label}<Icon name="arrow" size={16} /></ButtonLink>
              {!scope && <p className="mt-3 text-caption font-bold">Guest practice · Get feedback now. <Link to="/sign-in" state={{ fromCourse: true }} className="underline">Sign in first</Link> to save answers and earn XP.</p>}
            </div>
          </>}
        </Card>
        <Card className="order-3 min-w-0 p-5 sm:p-6">
          <h2 className="text-title">Choose a course</h2>
          <p className="my-2 text-caption text-ink-soft">A mission is a short lesson with a few checks. Start anywhere.</p>
          {catalog.data.courses.map((c, i) => <details key={c.courseId} className="border-t-2 border-line" open={crypto ? c.courseId === 'crypto-from-the-beginning' : next.course.courseId === c.courseId}>
            <summary className="cursor-pointer py-4 text-body font-extrabold">{i+1}. {c.title} <span className="ml-1 text-caption text-ink-soft">{home ? `${c.missions.filter(m => home.completedMissionIds.includes(m.id)).length} of ${c.missions.length} complete` : `${c.missions.length} ${c.missions.length === 1 ? 'mission' : 'missions'}`}</span></summary>
            <p className="text-caption text-ink-soft">{c.description}</p>
            {[...c.missions, ...c.challenges].map(m => <Link key={m.id} className="flex min-h-11 items-center justify-between gap-2 py-3 font-extrabold text-brand-text" to={`/learn/${m.id}`}>
              <span>{m.title}<span className="block text-caption font-bold text-ink-soft">{'checks' in m ? `${m.checks} checks` : 'Extra challenge'}{(home?.completedMissionIds.includes(m.id) || home?.completedChallengeIds.includes(m.id)) && ' · Completed'}</span></span><Icon name="arrow" size={16} />
            </Link>)}
          </details>)}
        </Card>
      </div>
      <div className="contents lg:block lg:min-w-0 lg:space-y-5">
        <Card className="p-5 sm:p-6">
          <Chip tone="learn">Solana · Real prices</Chip>
          <h2 className="mt-3 text-title">The $3 challenge</h2>
          <p className="mt-2 text-body text-ink-soft">Two portfolios. The same cash. Would the same purchase fit in both?</p>
          <ButtonLink className="mt-4" variant="secondary" to="/learn/three-dollars">Try the challenge</ButtonLink>
          <div className="mt-4 border-t-2 border-line pt-2"><Link className={courseLink} to="/learn/portfolio">Learn from your portfolio</Link><br/><Link className={courseLink} to="/learn/daily">Compare recent price moves</Link><br/><Link className={courseLink} to="/replay">Explore Market Replay</Link></div>
        </Card>
        <div className="order-4 min-w-0">{home ? <AccountProgress home={home} /> : !scope && <Card className="p-5"><h2 className="text-title">What stays with you?</h2><p className="mt-2 text-caption text-ink-soft">Guest answers last until you leave the activity. Ideas you choose to save stay in this browser, separate from account notes.</p><Link className={courseLink} to="/your-space">Open your notebook</Link></Card>}</div>
      </div>
    </div>
  </div>;
}
