import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  attemptAction, getAttempt, getCatalog, guestPractice, type LearningActionResult, type LearningAttemptView, type LearningCard, type LearningCourse
} from '../lib/learningApi';
import { BackLink, CommandError, CourseHeading, courseLink, coursePath, Quiz, ReadStatus, SignInForCourse, Sources } from '../components/CourseControls';
import { SaveIdea, Story, useNotebook } from '../components/CourseNotebook';
import { PoolLesson } from '../components/MarketLesson';
import { useCourse, useLearningCommand, useLearningRead } from '../components/CourseProvider';
import { Icon } from '../components/Icon';
import { Study } from './PortfolioLearning';
import { Pip } from '../components/Pip';
import { Button, ButtonLink, Card, Chip, Eyebrow } from '../components/ui';

const labels = { mission: 'Mission', challenge: 'Challenge', quick: 'Quick challenge', review: 'Review', practice: 'Notebook practice' };

function nextPage() {
  window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
}

function Next({ id, cards, version, book }: { id: string; cards: LearningCard[]; version: string; book: ReturnType<typeof useNotebook> }) {
  const pool = cards.find(card => card.exercise);
  const catalog = useLearningRead(getCatalog);
  const missions = catalog.data?.courses.flatMap(c => c.missions) ?? [];
  const position = missions.findIndex(m => m.id === id);
  const next = position >= 0 ? missions[position + 1] : undefined;
  return <div className="space-y-3 border-t-2 border-line pt-4">
    {pool && <><p>{pool.note}</p><SaveIdea card={pool} book={book} version={version} /></>}
    {id === 'practice-money' ? <ButtonLink to="/learn/three-dollars">Try the $3 challenge</ButtonLink> :
      next && <ButtonLink to={`/learn/${next.id}`}>Next: {next.title}</ButtonLink>}
    <div><Link className={courseLink} to="/replay?from=/learn">Explore Market Replay</Link><br/>
      <Link className={courseLink} to="/learn">Return to Learn</Link></div>
  </div>;
}

export function GuestActivity({ course, id }: { course: LearningCourse; id: string }) {
  const mission = course.missions.find(m => m.id === id);
  const challenge = course.challenges.find(c => c.id === id);
  const questions = mission?.cards.map(card => card.question) ?? challenge?.questions ?? [];
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<ReturnType<typeof guestPractice>>>>();
  const [answered, setAnswered] = useState(false);
  const { run, busy, locked, failure } = useLearningCommand('public');
  const book = useNotebook(false);
  const card = mission?.cards[index];
  const question = questions[index];
  const complete = index === questions.length - 1;
  const success = useRef<HTMLDivElement>(null);
  useEffect(() => { if (result?.correct) success.current?.focus(); }, [result]);
  if (!question) return <BackLink>Activity unavailable · Back to Learn</BackLink>;
  function check(choiceId?: string) {
    if (!question) return;
    void run(guestPractice(course.contentVersion, id, question.id, choiceId), value => {
      if (choiceId) setAnswered(true);
      setResult(value);
    });
  }
  const controls = result?.correct ? <div className="mt-4 scroll-mb-32 space-y-4" ref={success} tabIndex={-1}>
    <h2 className="text-title">{complete ? 'Mission complete' : 'That’s right.'}</h2>
    <p role="status">{result.feedback}</p>
    {complete ? <><p className="text-caption text-ink-soft">Guest practice complete. Answers and XP aren’t saved.</p>
      <Next id={id} cards={mission?.cards ?? []} version={course.contentVersion} book={book} /></> :
      <Button onClick={() => { setIndex(index + 1); setResult(undefined); setAnswered(false); nextPage(); }}>{card?.exercise ? 'Try a different example' : 'Next question'}<Icon name="arrow" size={16}/></Button>}
  </div> : <Quiz key={question.id} question={question} locked={locked} answer={check} hint={() => check()}
    feedback={busy ? 'Checking…' : result?.feedback}><CommandError failure={failure} /></Quiz>;
  return <div className="mx-auto max-w-5xl [overflow-wrap:anywhere]">
    <BackLink>Back to Learn</BackLink>
    <Eyebrow className="mt-2">{course.title} · {index + 1} of {questions.length}</Eyebrow>
    <CourseHeading>{mission?.title ?? challenge!.title}</CourseHeading>
    <p className="mt-2 text-caption text-ink-soft">Guest practice · No saved answers or XP. Hints and retries are free.</p>
    {card?.exercise ? <div className="mt-5"><PoolLesson card={card} reveal={answered}>{controls}</PoolLesson></div> :
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        {card ? <Story key={card.id} card={card} version={course.contentVersion} book={book} /> :
          <Card className="p-5"><p>{challenge?.description}</p><Sources sources={challenge?.sources ?? []} /></Card>}
        <Card className="min-w-0 p-5 sm:p-6"><Eyebrow tone="learn">Try it yourself</Eyebrow>{controls}</Card>
      </div>}
  </div>;
}

function ActivityContext({ attempt }: { attempt: LearningAttemptView }) {
  const { resource } = attempt;
  return (
    <Card className="p-6">
      <h2 className="text-title">{resource ? 'Two recorded closes' : 'Look back at the evidence'}</h2>
      {resource ? (
        <>
          <p className="mt-2 text-body text-ink-soft">Historical RAY/USDC on Solana, in {resource.currency}. Compare {resource.dates[0]} and {resource.dates[1]} using practice money. This question doesn’t place a trade.</p>
          <Link className={courseLink} to="/replay/guided/raydium">Try the guided replay</Link>
          <a className="inline-flex min-h-11 items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2" target="_blank" rel="noopener noreferrer" href={resource.attribution.url}>
            {resource.attribution.label} <Icon name="outward" size={14} />
          </a>
        </>
      ) : <p className="mt-2 text-body text-ink-soft">Try the question first, or open the sources to check the details.</p>}
      <Sources sources={attempt.sources} />
    </Card>
  );
}

function SavedAnswers({ attempt }: { attempt: LearningAttemptView }) {
  const items = attempt.progress.filter(item => item.completedAt);
  if (!items.length) return null;
  return (
    <details className="card mt-6 p-6" open={!!attempt.completedAt}>
      <summary className="min-h-11 cursor-pointer text-title">Saved answers ({items.length})</summary>
      <ol className="divide-y-2 divide-line">
        {items.map(item => {
          const question = attempt.questions.find(q => q.id === item.questionId)!;
          return (
            <li key={question.id} className="py-4">
              <p className="text-body font-extrabold">{question.prompt}</p>
              <p className="mt-1 text-caption font-bold text-brand-text">{question.kind === 'usd' ? `$${item.lastChoiceId}` : question.choices.find(c => c.id === item.lastChoiceId)?.text}</p>
              <p className="mt-1 text-caption text-ink-soft">{item.feedback}</p>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function Attempt({ initial, restore }: { initial: LearningAttemptView; restore: () => void }) {
  const { scope } = useCourse();
  const { run, failure, busy, locked } = useLearningCommand('attempt');
  const [result, setResult] = useState<LearningActionResult>();
  const [showAnswer, setShowAnswer] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const attempt = result?.attempt ?? initial;
  const book = useNotebook(attempt.cards.length > 0 && (!attempt.cards[0]?.exercise || !!attempt.completedAt || attempt.nextQuestionId !== attempt.cards[0]?.question.id));
  const { completedAt, nextQuestionId, kind } = attempt;
  const current = showAnswer ? result?.questionId : nextQuestionId;
  const index = attempt.questions.findIndex(q => q.id === current);
  const question = attempt.questions[index];
  const progress = attempt.progress[index];
  const card = attempt.cards.find(item => item.question.id === current);
  const complete = !!completedAt;
  const catalog = useLearningRead(getCatalog);
  const course = catalog.data?.courses.find(c => c.courseId === attempt.courseId);
  const example = card?.exercise ? card : complete ? attempt.cards.find(c => c.exercise) : undefined;
  const outdated = failure && ['LEARNING_ATTEMPT_CHANGED', 'LEARNING_QUESTION_CHANGED', 'LEARNING_ATTEMPT_COMPLETE'].includes(failure.code ?? '');
  const expired = failure && ['LEARNING_QUICK_EXPIRED', 'LEARNING_REVIEW_CHANGED'].includes(failure.code ?? '');
  useEffect(() => {
    if (showAnswer) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [showAnswer]);
  function act(choiceId?: string) {
    if (!scope || !question || locked || showAnswer || complete) return;
    const fields = { contractVersion: '1', questionId: question.id, expectedVersion: attempt.version } as const;
    const send = attemptAction(scope, attempt, choiceId ? { ...fields, type: 'answer', choiceId } : { ...fields, type: 'hint' });
    void run(send, (action, replay) => {
      if (replay) return restore();
      setResult(action);
      setShowAnswer(action.correct === true);
    });
  }
  const controls = showAnswer || complete ? (
            <div tabIndex={-1} ref={feedback} className="scroll-mb-28 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Pip mood="happy" size={52} />
                <h2 className="text-title">{complete ? `${labels[kind]} complete` : 'That’s right.'}</h2>
              </div>
              {result && <p role="status" className="text-body text-ink-soft">{result.feedback}</p>}
              <div className="flex flex-wrap gap-2">
                {!!result?.xpAwarded && <Chip tone="reward">+{result.xpAwarded} XP</Chip>}
                <Chip tone="learn">{attempt.totalXp} XP total</Chip>
              </div>
              {result?.xpAwarded === 0 && <p className="text-caption font-bold text-ink-soft">You’ve already earned XP for this question.</p>}
              {result?.dailyCreditAwarded && <p className="text-caption font-bold text-brand-text">Today counts as a learning day.</p>}
              {complete && attempt.nextReviewLocalDate && <p className="text-caption text-ink-soft">Next review: {attempt.nextReviewLocalDate}</p>}
              {complete ? (
                kind === 'mission' ? <Next id={attempt.activityId} cards={attempt.cards} version={attempt.contentVersion} book={book} /> :
                <ButtonLink to={kind === 'practice' ? '/your-space' : coursePath}>{kind === 'practice' ? 'Your notebook' : 'Back to Learn'}</ButtonLink>
              ) : (
                <Button onClick={() => {
                  setShowAnswer(false);
                  window.scrollTo({ top: 0, behavior: 'instant' });
                  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
                }}>{card?.exercise ? 'Try a different example' : 'Next question'} <Icon name="arrow" size={16} /></Button>
              )}
            </div>
          ) : question && (
            <>
              <Eyebrow>Try a quick check</Eyebrow>
              <Quiz key={question.id} question={question} lastChoice={progress?.lastChoiceId} locked={locked || !!outdated || !!expired}
                answer={act} hint={() => act()} feedback={busy ? 'Checking…' : progress?.feedback}>
                <CommandError failure={failure} />
                {outdated && <Button className="mt-3" variant="secondary" onClick={restore}>Reopen activity</Button>}
                {expired && <ButtonLink className="mt-3" to={coursePath}>Back to course</ButtonLink>}
              </Quiz>
              {kind === 'practice' && <p className="mt-4 text-caption text-ink-soft">Practice won’t repeat a previous XP award or add a learning day.</p>}
            </>
          );
  return (
    <div className="mx-auto max-w-5xl [overflow-wrap:anywhere]">
      <BackLink>Back to Learn</BackLink>
      <header className="my-4">
        <Eyebrow>{course?.title} · {labels[kind]} {question && !complete && ` / ${index + 1} of ${attempt.questions.length}`}</Eyebrow>
        <CourseHeading>{attempt.title}</CourseHeading>
        <p className="mt-2 text-caption text-ink-soft">Answers save privately to your account. Each check earns points once, even after a hint.</p>
      </header>
      {example ? <PoolLesson card={example} reveal={complete || !!progress?.answers}>{controls}</PoolLesson> :
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          {card ? <Story key={card.id} card={card} book={book} version={attempt.contentVersion} /> : !complete && <ActivityContext attempt={attempt} />}
          <Card className="min-w-0 p-6">{controls}</Card>
        </div>}
      {(!showAnswer || complete) && <SavedAnswers attempt={attempt} />}
    </div>
  );
}

export function Activity() {
  const { attemptId = '' } = useParams();
  const { scope } = useCourse();
  const load = useCallback(async (signal: AbortSignal) => {
    if (scope) return getAttempt(attemptId, scope, signal);
  }, [attemptId, scope]);
  const { data, error, reload, restore } = useLearningRead(scope ? load : null);
  if (!data) return (
    <Card className="p-6">
      <BackLink />
      {scope ? <ReadStatus error={error} reload={reload} /> : <SignInForCourse />}
    </Card>
  );
  if (data.contentVersion === 'portfolio-learning-v1') return <Study key={data.attemptId} initial={data} restore={restore} />;
  return <Attempt key={data.attemptId} initial={data} restore={restore} />;
}
