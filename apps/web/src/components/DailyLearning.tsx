import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  answerAttempt,
  getAttempt,
  getCourse,
  getHome,
  hintAttempt,
  mapLearningError,
  setPreferences,
  startAttempt,
  type LearningAttempt,
  type LearningCourse,
  type LearningHome
} from '../lib/learning';
import { newIdempotencyKey } from '../lib/trading';
import { useAuth } from './AuthProvider';
import { ChallengeList } from './ChallengeList';
import { Dropdown } from './Dropdown';
import { Icon } from './Icon';
import { Button, Card, Chip, EmptyOrError, Eyebrow, Skeleton, cx } from './ui';

function AttemptRunner({ attemptId, course, onDone }: { attemptId: string; course: LearningCourse | null; onDone: () => void }) {
  const [attempt, setAttempt] = useState<LearningAttempt | null>(null);
  const [choice, setChoice] = useState('');
  const [feedback, setFeedback] = useState<{ correct: boolean | null; text: string; xp: number; daily: boolean } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const actionKeyRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const fresh = await getAttempt(attemptId);
      if (loadSeqRef.current === seq) setAttempt(fresh);
    } catch (err) {
      if (loadSeqRef.current === seq) setError(mapLearningError(err).message);
    }
  }, [attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error && !attempt) {
    return (
      <Card className="p-5 sm:p-6">
        <EmptyOrError title="This lesson needs a moment." message={error} retry={() => void load()} />
        <Button type="button" variant="secondary" className="mt-4" onClick={onDone}>
          Back to daily learning
        </Button>
      </Card>
    );
  }
  if (!attempt) {
    return (
      <Card className="min-h-[320px] p-5 sm:p-6" aria-busy="true">
        <span className="sr-only">Loading your lesson…</span>
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-4 h-32 w-full" />
      </Card>
    );
  }

  const currentProgress = attempt.progress.find(p => p.completedAt === null);
  const currentQuestion = attempt.questions.find(q => q.id === (currentProgress?.questionId ?? attempt.nextQuestionId));
  const currentCard = currentQuestion ? attempt.cards.find(c => c.question.id === currentQuestion.id) : undefined;
  const questionIndex = currentProgress ? attempt.progress.indexOf(currentProgress) : attempt.progress.length;
  const complete = attempt.completedAt !== null;
  const challenge = attempt.kind === 'challenge' && course?.contentVersion === attempt.contentVersion
    ? course.challenges.find(item => item.id === attempt.activityId)
    : undefined;

  const act = async (type: 'answer' | 'hint') => {
    if (!currentQuestion || pending) return;
    if (type === 'answer' && !choice) {
      setError('Choose an answer first.');
      return;
    }
    setError('');
    setPending(true);
    actionKeyRef.current ??= newIdempotencyKey();
    try {
      const result = type === 'answer'
        ? await answerAttempt(attempt.attemptId, attempt.version, currentQuestion.id, choice, actionKeyRef.current)
        : await hintAttempt(attempt.attemptId, attempt.version, currentQuestion.id, actionKeyRef.current);
      actionKeyRef.current = null;
      setAttempt(result.attempt);
      setFeedback({ correct: result.correct, text: result.feedback, xp: result.xpAwarded, daily: result.dailyCreditAwarded });
      setChoice('');
      window.dispatchEvent(new CustomEvent('learning:xp-changed'));
    } catch (err) {
      const mapped = mapLearningError(err);
      setError(mapped.message);
      if (mapped.title === 'This changed just now.') void load();
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Eyebrow>Your lesson</Eyebrow>
        <Chip tone="learn">
          <span className="num">Question {Math.min(questionIndex + 1, attempt.questions.length)} of {attempt.questions.length}</span>
        </Chip>
        {attempt.totalXp > 0 && (
          <Chip tone="reward">
            <span className="num">{attempt.totalXp} XP</span>
          </Chip>
        )}
      </div>
      <h3 className="mt-2 text-title">{attempt.title}</h3>
      {challenge && !complete && <p className="mt-3 max-w-[65ch] text-body text-ink-soft">{challenge.description}</p>}

      {complete ? (
        <div className="mt-4">
          <p className="text-body font-extrabold text-ink">Lesson complete. Well noticed.</p>
          <p className="mt-1 text-caption font-bold text-ink-soft">
            Your answers and points are saved to your account.
            {attempt.kind !== 'practice' ? ' Today now counts toward your streak.' : ' Practice does not change your streak.'}
          </p>
          <Button type="button" className="mt-4" onClick={onDone}>
            Back to daily learning
          </Button>
        </div>
      ) : currentQuestion ? (
        <>
          {currentCard && (
            <div className="mt-4 rounded-control border-2 border-line bg-surface p-4">
              <p className="text-title">{currentCard.title}</p>
              <p className="mt-1 max-w-prose text-body text-ink-soft">{currentCard.story}</p>
            </div>
          )}
          <fieldset className="mt-4">
            <legend className="text-body font-extrabold">{currentQuestion.prompt}</legend>
            <div className="mt-3 space-y-2">
              {currentQuestion.choices.map(option => (
                <label
                  key={option.id}
                  className={cx(
                    'flex cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3 text-caption font-bold transition-colors',
                    choice === option.id ? 'border-learn bg-learn-tint text-learn-text' : 'border-line bg-white text-ink'
                  )}
                >
                  <input type="radio" name="attempt-answer" value={option.id} checked={choice === option.id} className="mt-0.5" onChange={() => setChoice(option.id)} />
                  <span>{option.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p className="mt-2 text-caption font-bold text-loss" role="alert">{error}</p>}
          {feedback && (
            <p className="mt-3 rounded-control border-2 border-learn bg-learn-tint px-4 py-3 text-caption font-bold text-learn-text" role="status">
              {feedback.correct === true ? 'That’s right. ' : feedback.correct === false ? 'Not quite. ' : ''}
              {feedback.text}
              {feedback.xp > 0 && <span className="num mt-1 block">+{feedback.xp} XP</span>}
              {feedback.daily && <span className="mt-1 block">Today counts toward your streak.</span>}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" disabled={pending} onClick={() => void act('answer')}>
              {pending ? 'Checking…' : 'Check answer'}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => void act('hint')}>
              Hint
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Pause here
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-3 text-caption font-bold text-ink-soft">No question is waiting here right now.</p>
      )}
    </Card>
  );
}

function WeekDots({ week }: { week: { date: string; credited: boolean }[] }) {
  return (
    <span className="flex gap-[4px]" role="img" aria-label={`Practised on ${week.filter(d => d.credited).length} of the last 7 days`}>
      {week.map(day => (
        <span
          key={day.date}
          title={day.date}
          className={`size-[12px] rounded-full border-2 ${day.credited ? 'border-brand bg-brand' : 'border-line-strong bg-white'}`}
        />
      ))}
    </span>
  );
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function DailyLearning() {
  const auth = useAuth();
  const [params, setParams] = useSearchParams();
  const [home, setHome] = useState<LearningHome | null>(null);
  const [course, setCourse] = useState<LearningCourse | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState('');
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [tzChoice, setTzChoice] = useState(browserTimeZone());
  const [tzSaving, setTzSaving] = useState(false);
  const tzKeyRef = useRef<string | null>(null);
  const tzPayloadRef = useRef('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [h, c] = await Promise.all([getHome(), getCourse().catch(() => null)]);
      setHome(h);
      if (c) setCourse(c);
      setTzChoice(h.timeZone);
    } catch (err) {
      setError(mapLearningError(err).message);
    }
  }, []);

  useEffect(() => {
    if (auth.status === 'signedin') void refresh();
  }, [auth.status, refresh]);

  const start = async (label: string, run: () => Promise<LearningAttempt>) => {
    setStarting(label);
    setError('');
    try {
      const attempt = await run();
      setActiveAttemptId(attempt.attemptId);
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err) {
      setError(mapLearningError(err).message);
    } finally {
      setStarting('');
    }
  };

  // Deep-link from course cards: /learn?practice=<cardId>
  useEffect(() => {
    const practiceCard = params.get('practice');
    if (!practiceCard || auth.status !== 'signedin' || activeAttemptId) return;
    const next = new URLSearchParams(params);
    next.delete('practice');
    setParams(next, { replace: true });
    void start('practice', () => startAttempt({ kind: 'practice', cardId: practiceCard }));
  }, [params, auth.status]);

  if (auth.status === 'loading') {
    return (
      <Card className="mt-8 min-h-[180px] p-5 sm:p-6" aria-busy="true">
        <span className="sr-only">Checking your sign-in…</span>
        <Skeleton className="h-7 w-52" />
        <Skeleton className="mt-4 h-16 w-full" />
      </Card>
    );
  }

  if (auth.status !== 'signedin') {
    return (
      <Card className="mt-8 p-5 sm:p-6">
        <Eyebrow>Daily learning</Eyebrow>
        <h2 className="mt-1 text-title">Your progress, saved to your account.</h2>
        <p className="mt-2 max-w-prose text-body text-ink-soft">
          Sign in to earn points for answers, build a gentle streak, and keep your notebook on every device. The
          course above is open to everyone without an account.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/sign-in" className="btn btn-primary">
            Sign in
          </Link>
          <Link to="/sign-up" className="btn btn-secondary">
            Create an account
          </Link>
        </div>
      </Card>
    );
  }

  if (activeAttemptId) {
    return (
      <div className="mt-8">
        <AttemptRunner
          attemptId={activeAttemptId}
          course={course}
          onDone={() => {
            setActiveAttemptId(null);
            void refresh();
          }}
        />
      </div>
    );
  }

  if (error && !home) {
    return (
      <div className="mt-8">
        <EmptyOrError title="Daily learning needs a moment." message={error} retry={() => void refresh()} />
      </div>
    );
  }
  if (!home) {
    return (
      <Card className="mt-8 min-h-[240px] p-5 sm:p-6" aria-busy="true">
        <span className="sr-only">Loading your daily learning…</span>
        <Skeleton className="h-7 w-52" />
        <Skeleton className="mt-4 h-24 w-full" />
      </Card>
    );
  }

  const timeZones = (() => {
    try {
      const all = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
      return all.length ? all : [browserTimeZone(), 'UTC', 'Africa/Lagos', 'Europe/London', 'America/New_York'];
    } catch {
      return [browserTimeZone(), 'UTC'];
    }
  })();

  const saveTimeZone = async () => {
    setError('');
    setTzSaving(true);
    if (tzPayloadRef.current !== tzChoice) {
      tzKeyRef.current = newIdempotencyKey();
      tzPayloadRef.current = tzChoice;
    }
    try {
      await setPreferences(tzChoice, tzKeyRef.current ?? newIdempotencyKey());
      tzKeyRef.current = null;
      tzPayloadRef.current = '';
      await refresh();
    } catch (err) {
      setError(mapLearningError(err).message);
    } finally {
      setTzSaving(false);
    }
  };

  return (
    <section aria-labelledby="daily-learning-heading" className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Daily learning · {home.timeZone}</Eyebrow>
          <h2 id="daily-learning-heading" className="mt-1 text-heading">Today’s story</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="reward">
            <span className="num">{home.totalXp} XP</span>
          </Chip>
          {home.streak.current > 0 && (
            <Chip tone="neutral">
              <Icon name="flame" size={14} className="text-ember" />
              <span className="num">{home.streak.current}-day streak</span>
            </Chip>
          )}
          <WeekDots week={home.streak.week} />
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-control border-2 border-line bg-surface px-4 py-3 text-caption font-bold text-ink" role="alert">
          {error}
          <button type="button" className="btn btn-secondary btn-sm ml-3" onClick={() => void refresh()}>
            Try again
          </button>
        </p>
      )}

      {!home.timeZoneLocked && (
        <Card className="mt-4 flex flex-wrap items-end gap-3 p-5">
          <div className="min-w-[min(100%,14rem)] flex-1">
            <label className="text-caption font-extrabold text-ink-soft" htmlFor="learning-tz">
              Learning time zone
            </label>
            <Dropdown
              id="learning-tz"
              ariaLabel="Learning time zone"
              className="mt-1"
              value={tzChoice}
              onChange={setTzChoice}
              options={timeZones.map(tz => ({ value: tz, label: tz }))}
            />
          </div>
          <Button type="button" disabled={tzSaving} onClick={() => void saveTimeZone()}>
            {tzSaving ? 'Saving…' : 'Save time zone'}
          </Button>
          <p className="w-full text-caption text-ink-muted">
            Your learning day follows this time zone. It locks after your first credited day.
          </p>
        </Card>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex h-full flex-col p-5 sm:p-6">
          <h3 className="text-title">Start where you are</h3>
          <div className="flex flex-1 flex-col justify-center py-4">
            {home.todayStory && <p className="text-body text-ink-soft">{home.todayStory.invitation}</p>}
            {!home.todayStory && !home.continueAttempt && !home.dueReviews.length && !home.quickChallengeAvailable && (
              <p className="text-caption font-bold text-ink-soft">You are all caught up here. Browse a story card below, or revisit a mission.</p>
            )}
          </div>
          <div className="mt-auto flex flex-col gap-2">
            {home.todayStory && (
              <Button
                type="button"
                disabled={starting === 'today'}
                onClick={() => void start('today', () => startAttempt({ kind: 'mission', missionId: home.todayStory!.missionId }))}
              >
                {starting === 'today' ? 'Starting…' : 'Today’s story'}
              </Button>
            )}
            {home.continueAttempt && (
              <Button type="button" variant="secondary" onClick={() => setActiveAttemptId(home.continueAttempt!.attemptId)}>
                Continue where you left off
              </Button>
            )}
            {home.dueReviews.map(review => (
              <Button
                key={review.missionId}
                type="button"
                variant="secondary"
                disabled={starting === `review-${review.missionId}`}
                onClick={() => void start(`review-${review.missionId}`, () => startAttempt({ kind: 'review', missionId: review.missionId }))}
              >
                Review due {review.dueLocalDate}
              </Button>
            ))}
            {home.quickChallengeAvailable && (
              <Button
                type="button"
                variant="secondary"
                disabled={starting === 'quick'}
                onClick={() => void start('quick', () => startAttempt({ kind: 'quick' }))}
              >
                Today’s quick challenge
              </Button>
            )}
          </div>
        </Card>

        <Card className="h-full p-5 sm:p-6">
          <h3 className="text-title">Your timeline</h3>
          <ol className="mt-3 space-y-2">
            {home.timeline.map((item, index) => (
              <li key={item.missionId} className="flex flex-wrap items-center gap-2 text-caption font-bold text-ink-soft">
                <span className={cx('grid size-8 place-items-center rounded-full border-2', item.completedAt ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-surface')} aria-hidden="true">
                  {item.completedAt ? <Icon name="check" size={14} /> : <span className="num">0{index + 1}</span>}
                </span>
                <span className="min-w-0 flex-1">{course?.missions.find(m => m.id === item.missionId)?.title ?? item.title}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={starting === item.missionId}
                  onClick={() => void start(item.missionId, () => startAttempt({ kind: 'mission', missionId: item.missionId }))}
                >
                  {item.completedAt ? 'Revisit' : 'Start'}
                </Button>
              </li>
            ))}
          </ol>
          <p className="num mt-3 text-caption text-ink-muted">
            Core progress {home.coreXpEarned} of {home.coreXpAvailable} XP · Notebook {home.notebookCount} saved
          </p>
          {home.wins.length > 0 && (
            <p className="mt-1 text-caption font-bold text-brand-text">Win: {home.wins.map(w => w.title).join(', ')}</p>
          )}
        </Card>
      </div>

      {course && course.challenges.length > 0 && (
        <div className="mt-4">
          <ChallengeList challenges={course.challenges} action={challenge => (
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={Boolean(starting)}
              onClick={() => void start(challenge.id, () => startAttempt({ kind: 'challenge', challengeId: challenge.id }))}
            >
              {starting === challenge.id ? 'Starting…' : home.completedChallengeIds.includes(challenge.id) ? 'Revisit' : 'Start'}
              <span className="sr-only"> {challenge.title}</span>
            </Button>
          )} />
        </div>
      )}
    </section>
  );
}
