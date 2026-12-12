import type { LessonSummary } from '../lib/content';
import { useLearning } from './LearningProvider';
import { ButtonLink, Card, Chip, Eyebrow } from './ui';

/** Forgiving Mon–Sun practice dots: filled on days with a reflection or a lesson completion. No resets, no red. */
function WeeklyDots() {
  const { state } = useLearning();
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const active = new Set<string>();
  for (const at of Object.values(state.completedAt)) active.add(at.slice(0, 10));
  for (const reflection of state.reflections) active.add(reflection.createdAt.slice(0, 10));
  const filled = days.map((_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    // createdAt values are UTC ISO; compare in UTC date terms for reflections/completions stored as ISO.
    return active.has(key) || active.has(day.toISOString().slice(0, 10));
  }).filter(Boolean).length;
  return (
    <div className="mt-3 flex items-center gap-2">
      <span className="text-eyebrow text-learn-text">This week</span>
      <span className="flex gap-1" role="img" aria-label={`Practised on ${filled} of 7 days this week`}>
        {days.map((day, index) => (
          <span
            key={day}
            title={day}
            className={`size-3 rounded-full border-2 ${filledDay(index, monday, state) ? 'border-brand bg-brand' : 'border-line-strong bg-white'}`}
          />
        ))}
      </span>
      <span className="sr-only">Monday to Sunday. A filled dot means a reflection or a finished lesson that day.</span>
    </div>
  );
}

function filledDay(index: number, monday: Date, state: { completedAt: Record<string, string>; reflections: { createdAt: string }[] }): boolean {
  const day = new Date(monday);
  day.setDate(monday.getDate() + index);
  const localKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const utcKey = day.toISOString().slice(0, 10);
  const stamps = [...Object.values(state.completedAt), ...state.reflections.map(r => r.createdAt)];
  return stamps.some(at => at.slice(0, 10) === localKey || at.slice(0, 10) === utcKey);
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
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <Card tone="learn" className={`p-5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <Eyebrow tone="learn">Today’s practice</Eyebrow>
        <Chip tone="reward">+10 XP</Chip>
      </div>
      <h2 className="mt-2 text-title">{lesson.title}</h2>
      <p className="mt-1 text-caption font-bold text-ink-soft">{lesson.description}</p>
      <div className="mt-4 flex items-center gap-3">
        <div
          className="h-4 flex-1 overflow-hidden rounded-full bg-white"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
          aria-label={`${completed} of ${total} lessons completed`}
        >
          <span className="block h-full rounded-full bg-brand transition-all duration-press" style={{ width: `${percent}%` }} />
        </div>
        <span className="num shrink-0 text-caption font-extrabold">
          {completed} of {total}
        </span>
      </div>
      <WeeklyDots />
      <ButtonLink to={`/learn/${lesson.id}`} className="mt-3 w-full">
        Continue
      </ButtonLink>
    </Card>
  );
}
