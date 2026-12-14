import type { LessonSummary } from '../lib/content';
import { activityDayKeys, currentWeekDayKeys } from '../lib/activityDays';
import { useLearning } from './LearningProvider';
import { useCourse } from './CourseProvider';
import { Button } from './ui';
import { ButtonLink, Card, Chip, Eyebrow } from './ui';

/** Forgiving Mon–Sun practice dots: filled on days with a reflection or a lesson completion. No resets, no red.
 *  One rule (Phase B1): a day is the user's local calendar day — see lib/activityDays. */
function WeeklyDots() {
  const { state } = useLearning();
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
  const weekKeys = currentWeekDayKeys();
  const active = activityDayKeys(state);
  const filled = weekKeys.filter(key => active.has(key)).length;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-eyebrow text-learn-text">This week</span>
      <span className="flex max-w-full gap-1" role="img" aria-label={`Practised on ${filled} of 7 days this week`}>
        {days.map((day, index) => (
          <span
            key={day}
            title={day}
            className={`size-[12px] rounded-full border-2 ${active.has(weekKeys[index]!) ? 'border-brand bg-brand' : 'border-line-strong bg-white'}`}
          />
        ))}
      </span>
      <span className="sr-only">Monday to Sunday. A filled dot means a reflection or a finished lesson that day.</span>
    </div>
  );
}

export function LessonCard({
  lesson,
  completed,
  total,
  className = ''
}: {
  lesson: LessonSummary;
  completed: number;
  total: number;
  className?: string;
}) {
  const { home, scope, error, reload } = useCourse();
  if (scope && !home) return (
    <Card tone="learn" className={`p-5 ${className}`}>
      <Eyebrow tone="learn">Today’s practice</Eyebrow>
      <p role="status" className="mt-2 text-caption text-ink-soft">{error || 'Checking your progress…'}</p>
      {error && <Button className="mt-3" variant="secondary" onClick={reload}>Try again</Button>}
    </Card>
  );
  const resume = home?.continueAttempt;
  const story = home?.todayStory;
  if (home) {
    completed = home.completedMissionIds.length;
    total = home.timeline.length;
  }
  const path = resume ? `/learn/crypto/attempts/${resume.attemptId}` : '/learn/crypto';
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <Card tone="learn" className={`p-5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <Eyebrow tone="learn">Today’s practice</Eyebrow>
        <Chip tone="reward">{home ? `${home.totalXp} XP` : '+10 XP'}</Chip>
      </div>
      <h2 className="mt-2 text-title">{home ? 'Crypto, from the beginning' : lesson.title}</h2>
      <p className="mt-1 text-caption font-bold text-ink-soft">{home ? (resume ? 'Pick up where you left off.' : story?.invitation ?? 'All missions complete. Revisit a story or check for reviews.') : lesson.description}</p>
      <div className="mt-4 flex items-center gap-3">
        <div
          className="h-4 flex-1 overflow-hidden rounded-full bg-white"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
          aria-label={`${completed} of ${total} ${home ? 'missions' : 'lessons'} completed`}
        >
          <span className="block h-full rounded-full bg-brand transition-all duration-press" style={{ width: `${percent}%` }} />
        </div>
        <span className="num shrink-0 text-caption font-extrabold">
          {completed} of {total}
        </span>
      </div>
      {home ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-eyebrow text-learn-text">Last 7 days</span>
          <span className="flex gap-1" role="img" aria-label={`Learning days: ${home.streak.week.filter(day => day.credited).map(day => day.date).join(', ') || 'none'}`}>
            {home.streak.week.map(day => <span key={day.date} title={day.date} className={`size-3 rounded-full border-2 ${day.credited ? 'border-brand bg-brand' : 'border-line-strong bg-white'}`} />)}
          </span>
        </div>
      ) : <WeeklyDots />}
      <ButtonLink to={home ? path : `/learn/${lesson.id}`} className="mt-3 w-full">
        Continue
      </ButtonLink>
    </Card>
  );
}
