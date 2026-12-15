import { useCallback } from 'react';
import { Navigate, useParams } from 'react-router';
import { getCatalog, getCourse } from '../lib/learningApi';
import { useCourse, useLearningRead } from '../components/CourseProvider';
import { BackLink, ReadStatus, StartButton } from '../components/CourseControls';
import { Card, Eyebrow } from '../components/ui';
import { useSession } from '../components/SessionProvider';
import { GuestActivity } from './Activity';
import { NotFound } from './YourSpace';

const legacy: Record<string, string> = { 'portfolio-mix': 'three-dollars', 'price-and-risk': 'daily', 'gains-and-losses': 'average-cost' };

export function Course({ sample = false }: { sample?: boolean }) {
  const { missionId = '' } = useParams();
  const id = sample ? 'satoshi' : missionId;
  const catalog = useLearningRead(getCatalog);
  const { session } = useSession();
  const { scope, home, error, reload } = useCourse();
  const course = catalog.data?.courses.find(c => [...c.missions, ...c.challenges].some(m => m.id === id));
  const mission = course?.missions.find(m => m.id === id);
  const entry = mission ?? course?.challenges.find(c => c.id === id);
  const read = useCallback((signal: AbortSignal) => getCourse(signal, course?.contentVersion), [course]);
  const content = useLearningRead(!scope && session.status !== 'restoring' && course ? read : null);
  if (Object.hasOwn(legacy, id)) return <Navigate to={`/learn/${legacy[id]}`} replace />;
  if (!catalog.data || session.status === 'restoring') return <ReadStatus {...catalog} />;
  if (!entry || !course) return <NotFound />;
  if (!scope) return content.data ? <GuestActivity key={id} course={content.data} id={id} /> : <ReadStatus {...content} />;
  if (!home) return <ReadStatus error={error} reload={reload} />;
  const done = [...home.completedMissionIds, ...home.completedChallengeIds].includes(id);
  const resume = home.continueAttempt;
  if (resume?.activityId === id && (resume.kind === 'mission' || resume.kind === 'challenge')) return <Navigate to={`/learn/attempts/${resume.attemptId}`} replace />;
  return <div className="mx-auto max-w-2xl"><BackLink>Back to Learn</BackLink>
    <Card className="mt-3 space-y-4 p-6">
      <Eyebrow>{course.title}</Eyebrow><h1 className="text-heading">{entry.title}</h1>
      <p className="text-body">{'checks' in entry ? entry.invitation : entry.description}</p>
      <p className="text-caption text-ink-soft">{done ? 'Completed. Review your saved answers anytime.' : 'Answers save privately to your account. You can pause, ask for hints and retry.'}</p>
      <StartButton input={mission ? { contractVersion: '1', kind: 'mission', missionId: id } : { contractVersion: '1', kind: 'challenge', challengeId: id }}>{done ? 'See my answers' : 'Start mission'}</StartButton>
    </Card>
  </div>;
}
