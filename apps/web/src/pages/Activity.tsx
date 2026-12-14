import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import {
  attemptAction, getAttempt, type LearningActionResult, type LearningAttemptView
} from '../lib/learningApi';
import { BackLink, CommandError, CourseHeading, coursePath, Quiz, ReadStatus, SignInForCourse, Sources } from '../components/CourseControls';
import { Story, useNotebook } from '../components/CourseNotebook';
import { useCourse, useLearningCommand, useLearningRead } from '../components/CourseProvider';
import { Icon } from '../components/Icon';
import { Pip } from '../components/Pip';
import { Button, ButtonLink, Card, Chip, Eyebrow } from '../components/ui';

const labels = { mission: 'Mission', challenge: 'Challenge', quick: 'Quick challenge', review: 'Review', practice: 'Notebook practice' };

function ActivityContext({ attempt }: { attempt: LearningAttemptView }) {
  const { resource } = attempt;
  return (
    <Card className="p-6">
      <h2 className="text-title">{resource ? 'Two recorded closes' : 'Look back at the evidence'}</h2>
      {resource ? (
        <>
          <p className="mt-2 text-body text-ink-soft">Historical RAY/USDC on Solana, in {resource.currency}. Compare {resource.dates[0]} and {resource.dates[1]} using practice money. This question doesn’t place a trade.</p>
          <p className="num mt-3 break-all text-caption text-ink-soft">Pool: {resource.pool}</p>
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
              <p className="mt-1 text-caption font-bold text-brand-text">{question.choices.find(c => c.id === item.lastChoiceId)?.text}</p>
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
  const book = useNotebook(attempt.cards.length > 0);
  const { completedAt, nextQuestionId, kind } = attempt;
  const current = showAnswer ? result?.questionId : nextQuestionId;
  const index = attempt.questions.findIndex(q => q.id === current);
  const question = attempt.questions[index];
  const progress = attempt.progress[index];
  const card = attempt.cards.find(item => item.question.id === current);
  const complete = !!completedAt;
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
  return (
    <div className="[overflow-wrap:anywhere]">
      <BackLink />
      <header className="mt-4">
        <Eyebrow>{labels[kind]} {question && !complete && ` / ${index + 1} of ${attempt.questions.length}`}</Eyebrow>
        <CourseHeading>{attempt.title}</CourseHeading>
      </header>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          {card ? <Story key={card.id} card={card} book={book} version={attempt.contentVersion} /> :
            !complete && <ActivityContext attempt={attempt} />}
          {(!showAnswer || complete) && <SavedAnswers attempt={attempt} />}
        </div>
        <Card className="min-w-0 p-6">
          {showAnswer || complete ? (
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
                <ButtonLink to={kind === 'practice' ? '/your-space' : coursePath}>{kind === 'practice' ? 'Your notebook' : 'Back to course'}</ButtonLink>
              ) : (
                <Button onClick={() => {
                  setShowAnswer(false);
                  window.scrollTo({ top: 0, behavior: 'instant' });
                  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
                }}>{card ? 'Next story' : 'Next question'} <Icon name="arrow" size={16} /></Button>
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
          )}
        </Card>
      </div>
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
  return <Attempt key={data.attemptId} initial={data} restore={restore} />;
}
