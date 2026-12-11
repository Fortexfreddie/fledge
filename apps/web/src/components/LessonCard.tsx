import type { Lesson } from '../lib/content';
import { ButtonLink, Card, Chip, Eyebrow } from './ui';

export function LessonCard({
  lesson,
  completed,
  total,
  className = ''
}: {
  lesson: Lesson;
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
      <ButtonLink to={`/learn/${lesson.id}`} className="mt-3 w-full">
        Continue
      </ButtonLink>
    </Card>
  );
}
