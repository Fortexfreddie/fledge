import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  changeTimeZone, checkSample, getCourse, type LearningCourse, type LearningHome, type LearningMission
} from '../lib/learningApi';
import {
  BackLink, CommandError, CourseHeading, courseLink, coursePath, Quiz, ReadStatus, SignInForCourse, Sources, StartButton
} from '../components/CourseControls';
import { Story, useNotebook } from '../components/CourseNotebook';
import { useCourse, useLearningCommand, useLearningRead } from '../components/CourseProvider';
import { Icon } from '../components/Icon';
import { Button, ButtonLink, Card, Chip, cx, Eyebrow, SectionHeading } from '../components/ui';

function LearningDays({ home }: { home: LearningHome }) {
  const { scope } = useCourse();
  const { run, failure, busy, locked, clear } = useLearningCommand();
  const [zone, setZone] = useState(home.timeZone);
  const [saved, setSaved] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!scope || locked || zone === home.timeZone) return;
    setSaved(false);
    void run(changeTimeZone(scope, zone), () => setSaved(true));
  }
  return (
    <Card className="min-w-0 p-6">
      <SectionHeading title="Learning days" action={<Icon name="flame" size={20} className="text-reward-text" />} />
      <p className="num mt-2 text-body font-extrabold">{home.streak.current} in a row · Best: {home.streak.best}</p>
      <ol className="mt-3 grid grid-cols-7 gap-1" aria-label="Last seven learning days">
        {home.streak.week.map(day => (
          <li key={day.date} className="flex flex-col items-center gap-1 text-caption font-bold" title={day.date}>
            <span className="sr-only">{day.date}: {day.credited ? 'credited' : 'not credited'}</span>
            <span aria-hidden="true" className="num">{day.date.slice(-2)}</span>
            <span aria-hidden="true" className={cx('grid size-6 place-items-center rounded-full border-2', day.credited ? 'border-brand bg-brand' : 'border-line bg-surface')}>
              {day.credited && <Icon name="check" size={14} />}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-caption font-bold text-ink-soft">
        {home.streak.creditedToday ? 'Today counts. Take the rest at your pace.' : 'Finish a mission, review or challenge to count today.'}
      </p>
      <p className="mt-2 text-caption text-ink-soft">{home.todayLocalDate} · {home.timeZone}</p>
      {!home.timeZoneLocked && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-caption font-extrabold text-brand-text">Set learning time zone</summary>
          <form onSubmit={submit}>
            <label className="block text-caption font-extrabold" htmlFor="learning-zone">Time zone</label>
            <select className="field mt-2" id="learning-zone" value={zone} disabled={locked} aria-describedby="zone-info"
              onChange={event => { setZone(event.target.value); setSaved(false); clear(); }}>
              {[...new Set(['UTC', home.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone, ...Intl.supportedValuesOf('timeZone')])].map(item => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <p className="mt-2 text-caption text-ink-soft" id="zone-info">This becomes fixed after your first learning day.</p>
            <Button className="mt-3" type="submit" disabled={locked || zone === home.timeZone}>{busy ? 'Saving…' : 'Save time zone'}</Button>
            <CommandError failure={failure} />
            {saved && <p role="status" className="mt-2 text-caption font-bold text-brand-text">Time zone saved.</p>}
          </form>
        </details>
      )}
    </Card>
  );
}

function Progress({ home, course }: { home: LearningHome; course: LearningCourse }) {
  const active = home.continueAttempt;
  const story = home.todayStory;
  return (
    <>
      <Card tone="learn" className="min-w-0 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow tone="learn">Your progress</Eyebrow>
          <Chip tone="reward">{home.totalXp} XP</Chip>
        </div>
        <h2 className="mt-2 text-title">{home.completedMissionIds.length} of {course.missions.length} missions</h2>
        <p className="num mt-1 text-caption font-bold">{home.coreXpEarned} of {home.coreXpAvailable} core XP</p>
        <p className="mt-2 text-caption font-bold text-ink-soft">
          {active ? 'Your next question is right where you left it.' : story?.invitation ?? 'You’ve finished every mission. Revisit any story or try a challenge.'}
        </p>
        {(active || story) && <div className="mt-4">
          {active ? <ButtonLink to={`${coursePath}/attempts/${active.attemptId}`}>Resume {active.kind}</ButtonLink> :
            story && <StartButton input={{ contractVersion: '1', kind: 'mission', missionId: story.missionId }}>Start mission</StartButton>}
        </div>}
        <Link to="/your-space" className={`${courseLink} mt-2`}><Icon name="note" size={16} />Course notes ({home.notebookCount})</Link>
      </Card>
      {home.dueReviews.length > 0 ? (
        <Card className="p-6">
          <h2 className="text-title">Ready for review</h2>
          {home.dueReviews.map(item => (
            <div key={item.missionId} className="mt-4 space-y-3">
              <p className="text-body font-extrabold">{course.missions.find(m => m.id === item.missionId)?.title}</p>
              <StartButton secondary input={{ contractVersion: '1', kind: 'review', missionId: item.missionId }}>Review {item.stage} of 2</StartButton>
            </div>
          ))}
        </Card>
      ) : home.quickChallengeAvailable && active?.kind !== 'quick' && (
        <Card className="space-y-3 p-6">
          <h2 className="text-title">One more question?</h2>
          <p className="text-caption font-bold text-ink-soft">Revisit something you’ve learned. This question is available today.</p>
          <StartButton secondary input={{ contractVersion: '1', kind: 'quick' }}>Quick challenge</StartButton>
        </Card>
      )}
      <LearningDays home={home} />
      {home.firstTry.answered > 0 && (
        <Card className="p-6">
          <h2 className="text-title">Your wins</h2>
          {home.wins.map(win => <p className="mt-2 text-body font-extrabold" key={win.id}><Icon className="mr-2 inline" name="sparkle" size={18} />{win.title}</p>)}
          <p className="mt-2 text-caption font-bold text-ink-soft">First try: {home.firstTry.correct} of {home.firstTry.answered} correct, {home.firstTry.correctWithoutHint} without a hint.</p>
          <ul className="mt-2 space-y-2">
            {home.timeline.filter(item => item.unlocked).map(item => (
              <li key={item.missionId} className="text-caption font-bold"><Icon name="check" size={16} className="mr-1 inline text-brand-text" />{item.title}</li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Overview({ course }: { course: LearningCourse }) {
  const { home, scope, error, reload } = useCourse();
  const matches = home?.courseId === course.courseId && home.contentVersion === course.contentVersion;
  const progress = matches ? home : undefined;
  return (
    <div className="[overflow-wrap:anywhere]">
      <BackLink to="/learn">Back to Learn</BackLink>
      <header className="mt-4">
        <Eyebrow>A little learning</Eyebrow>
        <CourseHeading>{course.title}</CourseHeading>
        <p className="mt-3 max-w-2xl text-body text-ink-soft">From an email about Bitcoin to a market on Solana. Pick a story that makes you curious.</p>
      </header>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-start-3 lg:row-start-1">
          {scope ? progress ? <Progress home={progress} course={course} /> : (
            <Card className="p-6"><ReadStatus error={home ? 'This course no longer matches your progress. Refresh to get the latest version.' : error} reload={reload} /></Card>
          ) : (
            <Card tone="learn" className="space-y-4 p-6">
              <Eyebrow tone="learn">Try a question</Eyebrow>
              <h2 className="text-title">Can the same payment be spent twice?</h2>
              <ButtonLink to={`${coursePath}/sample`}>Try the sample <Icon name="arrow" size={16} /></ButtonLink>
              <SignInForCourse />
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-6 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          <Card className="p-6">
            <SectionHeading title="Explore the missions" action={<Chip tone="learn">{course.coreXpAvailable} core XP</Chip>} />
            <p className="mt-2 text-caption font-bold text-ink-soft">Earn 10 XP once per question. A hint or another try costs nothing.</p>
            <ol className="mt-4 border-t-2 border-line">
              {course.missions.map((mission, index) => {
                const done = progress?.completedMissionIds.includes(mission.id);
                return (
                  <li key={mission.id}>
                    <Link to={`${coursePath}/missions/${mission.id}`} className="flex gap-4 border-b-2 border-line py-4 hover:bg-surface">
                      <span aria-hidden="true" className={cx('grid size-11 shrink-0 place-items-center rounded-full border-2 text-caption font-extrabold',
                        done ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-surface text-ink-soft')}>
                        {done ? <Icon name="check" size={18} /> : `0${index + 1}`}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-body font-extrabold">{mission.title}</span>
                        <span className="mt-1 block text-caption text-ink-soft">{mission.invitation}</span>
                        <span className="mt-2 inline-flex items-center gap-1 text-caption font-extrabold text-brand-text">{done ? 'Completed · Revisit' : 'Explore mission'} <Icon name="arrow" size={14} /></span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </Card>
          {course.challenges.length > 0 && <Card className="p-6">
            <SectionHeading title="Extra challenges" />
            {course.challenges.map(challenge => (
              <div key={challenge.id} className="mt-4 border-t-2 border-line pt-4">
                <h3 className="text-body font-extrabold">{challenge.title}</h3>
                <p className="mt-1 text-caption text-ink-soft">{challenge.resource ? 'Use two historical Solana prices to think through a practice decision. No trade is needed.' : challenge.description}</p>
                <Sources sources={challenge.sources} />
                {progress && <StartButton secondary input={{ contractVersion: '1', kind: 'challenge', challengeId: challenge.id }}>
                  {progress.completedChallengeIds.includes(challenge.id) ? 'Revisit challenge' : 'Try challenge'}
                </StartButton>}
              </div>
            ))}
          </Card>}
          {scope && <Link className={courseLink} to={`${coursePath}/sample`}>Try the public sample</Link>}
        </div>
      </div>
    </div>
  );
}

function Sample({ course }: { course: LearningCourse }) {
  const card = course.missions.flatMap(m => m.cards).find(c => c.id === course.sampleCardId)!;
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkSample>>>();
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => pending.current?.abort(), []);
  const { scope } = useCourse();
  const next = course.missions.find(m => m.cards.some(c => c.id === result?.nextCardId));
  async function answer(choice: string) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError(false);
    try {
      setResult(await checkSample(course.contentVersion, card.question.id, choice, request.signal));
    } catch {
      if (!request.signal.aborted) setError(true);
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="[overflow-wrap:anywhere]">
      <BackLink />
      <Eyebrow className="mt-4">Public sample</Eyebrow>
      <CourseHeading>{card.title}</CourseHeading>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <p className="text-body text-ink-soft">{card.story}</p>
          <Sources sources={card.sources} />
        </Card>
        <Card className="min-w-0 p-6">
          <Eyebrow>Try a quick check</Eyebrow>
          <p className="mt-2 text-caption text-ink-soft">This sample doesn’t save progress or earn XP.</p>
          {result?.correct ? (
            <div className="mt-4 space-y-3">
              <p role="status" className="text-body font-extrabold text-brand-text">{result.feedback}</p>
              {next && <ButtonLink to={`${coursePath}/missions/${next.id}`}>Next story <Icon name="arrow" size={16} /></ButtonLink>}
              {!scope && <SignInForCourse />}
            </div>
          ) : (
            <Quiz question={card.question} locked={busy} answer={answer} feedback={busy ? 'Checking…' : result?.feedback}>
              {error && <p role="alert" className="text-caption font-bold text-loss">We couldn’t check that answer. Please try again.</p>}
            </Quiz>
          )}
        </Card>
      </div>
    </div>
  );
}

function Mission({ mission, course }: { mission: LearningMission; course: LearningCourse }) {
  const { home, scope } = useCourse();
  const book = useNotebook();
  const resume = home?.continueAttempt;
  return (
    <div className="[overflow-wrap:anywhere]">
      <BackLink />
      <header className="mt-4">
        <Eyebrow>{course.title}</Eyebrow>
        <CourseHeading>{mission.title}</CourseHeading>
        <p className="mt-3 text-body text-ink-soft">{mission.invitation}</p>
      </header>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-3">
        <Card tone="learn" className="min-w-0 space-y-4 p-6 lg:col-start-3 lg:row-start-1">
          <h2 className="text-title">{mission.cards.length} stories, {mission.cards.length} questions</h2>
          {scope ? (
            resume?.kind === 'mission' && resume.missionId === mission.id ? <ButtonLink to={`${coursePath}/attempts/${resume.attemptId}`}>Resume mission</ButtonLink> :
              <StartButton input={{ contractVersion: '1', kind: 'mission', missionId: mission.id }}>
                {home?.completedMissionIds.includes(mission.id) ? 'See saved answers' : 'Start mission'}
              </StartButton>
          ) : <><ButtonLink to={`${coursePath}/sample`}>Try the sample</ButtonLink><SignInForCourse /></>}
        </Card>
        <div className="min-w-0 space-y-6 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          {mission.cards.map(card => <Story key={card.id} card={card} book={book} version={course.contentVersion} />)}
        </div>
      </div>
    </div>
  );
}

export function Course({ sample = false }: { sample?: boolean }) {
  const { missionId } = useParams();
  const { data, error, reload } = useLearningRead(getCourse);
  if (!data) return <Card className="p-6"><BackLink to="/learn">Back to Learn</BackLink><ReadStatus error={error} reload={reload} /></Card>;
  if (sample) return <Sample course={data} />;
  if (!missionId) return <Overview course={data} />;
  const mission = data.missions.find(m => m.id === missionId);
  return mission ? <Mission key={mission.id} mission={mission} course={data} /> : (
    <><BackLink /><CourseHeading>We couldn’t find that mission.</CourseHeading></>
  );
}
