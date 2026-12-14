import { useCourse, useLearningRead } from './CourseProvider';
import type { Catalog, LearningHome } from '../lib/learningApi';
import { ButtonLink, Card, Eyebrow } from './ui';

export function nextStep(catalog: Catalog, home?: LearningHome) {
  const resume = home?.continueAttempt;
  const id = resume ? resume.missionId ?? resume.activityId : home?.todayStory?.missionId;
  const course = catalog.courses.find(c => [...c.missions, ...c.challenges].some(m => m.id === id)) ?? catalog.courses[0]!;
  const mission = course.missions.find(m => m.id === id) ?? course.missions[0]!;
  const extra = course.challenges.find(m => m.id === id);
  const complete = home && !resume && !home.todayStory;
  return { course, title: complete ? 'All missions complete' : extra?.title ?? mission.title,
    detail: complete ? 'Revisit a mission, check for reviews or practise with recent market data.' : extra?.description ?? mission.invitation,
    to: complete ? '/learn/daily' : resume ? `/learn/attempts/${resume.attemptId}` : `/learn/${mission.id}`,
    label: complete ? 'Try daily practice' : resume ? 'Resume activity' : home?.completedMissionIds.length ? 'Continue learning' : 'Start here' };
}

const loadIndex = async (signal: AbortSignal) => (await import('../lib/learningApi')).getCatalog(signal);

export function LessonCard() {
  const { home, scope, error } = useCourse();
  const catalog = useLearningRead(loadIndex);
  const next = catalog.data && (!scope || home) ? nextStep(catalog.data, home) : undefined;
  return <Card tone="learn" className="p-5">
    <Eyebrow tone="learn">{next?.course.title ?? 'Learn'}</Eyebrow>
    <h2 className="mt-2 text-title">{next?.title ?? (error || catalog.error ? 'Learning is unavailable' : 'Checking your next step…')}</h2>
    <p className="mt-1 text-caption font-bold text-ink-soft">{next?.detail}</p>
    {home && <p className="mt-3 text-caption font-extrabold">{home.completedMissionIds.length} of {home.timeline.length} missions complete overall</p>}
    <ButtonLink to={next?.to ?? '/learn'} className="mt-3 w-full">{next?.label ?? 'Open Learn'}</ButtonLink>
  </Card>;
}
