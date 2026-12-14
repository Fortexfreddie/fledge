import { useCallback, useEffect, useState } from 'react';
import {
  checkSample,
  getCourse,
  mapLearningError,
  type LearningCourse
} from '../lib/learning';
import { Icon } from './Icon';
import { Button, Card, EmptyOrError, Eyebrow, Skeleton, cx } from './ui';

/** Public sample question: feedback only, no points, nothing saved. */
function SampleCheck({ course }: { course: LearningCourse }) {
  const sampleCard = course.missions.flatMap(m => m.cards).find(c => c.id === course.sampleCardId);
  const [choice, setChoice] = useState('');
  const [result, setResult] = useState<{ correct: boolean; feedback: string; nextCardId: string | null } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  if (!sampleCard) return null;
  const question = sampleCard.question;

  const submit = async () => {
    setError('');
    if (!choice) {
      setError('Choose an answer first.');
      return;
    }
    setPending(true);
    try {
      const res = await checkSample(course.contentVersion, question.id, choice);
      setResult(res);
    } catch (err) {
      setError(mapLearningError(err).title);
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="p-6">
      <Eyebrow>Try a sample question</Eyebrow>
      <h3 className="mt-1 text-title">{sampleCard.title}</h3>
      <p className="mt-2 max-w-prose text-body text-ink-soft">{sampleCard.story}</p>
      <fieldset className="mt-4">
        <legend className="text-body font-extrabold">{question.prompt}</legend>
        <div className="mt-3 space-y-2">
          {question.choices.map(option => (
            <label
              key={option.id}
              className={cx(
                'flex cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3 text-caption font-bold transition-colors',
                choice === option.id ? 'border-learn bg-learn-tint text-learn-text' : 'border-line bg-white text-ink'
              )}
            >
              <input type="radio" name="sample-answer" value={option.id} checked={choice === option.id} className="mt-0.5" onChange={() => setChoice(option.id)} />
              <span>{option.text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p className="mt-2 text-caption font-bold text-loss" role="alert">{error}</p>}
      {result && (
        <p className="mt-3 rounded-control border-2 border-learn bg-learn-tint px-4 py-3 text-caption font-bold text-learn-text" role="status">
          {result.correct ? 'That’s right. ' : 'Not quite. '}{result.feedback}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" disabled={pending} onClick={() => void submit()}>
          {pending ? 'Checking…' : 'Check answer'}
        </Button>
        <span className="text-caption text-ink-muted">Sample only — no points, nothing saved.</span>
      </div>
    </Card>
  );
}

/**
 * Public server course (Step 1): mission story cards and the sample
 * question. No sign-in, no personal data, no XP promises.
 */
export function ServerCourse() {
  const [course, setCourse] = useState<LearningCourse | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      setCourse(await getCourse());
    } catch (err) {
      setError(mapLearningError(err).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  if (error && !course) {
    return (
      <EmptyOrError
        title="The course needs a moment."
        message={error}
        retry={() => {
          setError('');
          setAttempt(v => v + 1);
        }}
      />
    );
  }
  if (!course) {
    return (
      <Card className="min-h-[480px] p-6" aria-busy="true">
        <span className="sr-only">Loading the course…</span>
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-4 h-40 w-full" />
        <Skeleton className="mt-4 h-40 w-full" />
      </Card>
    );
  }

  return (
    <section aria-labelledby="server-course-heading">
      <Eyebrow>Server course · No sign-in needed</Eyebrow>
      <h2 id="server-course-heading" className="mt-1 text-heading">{course.title}</h2>
      <p className="mt-2 max-w-2xl text-body text-ink-soft">
        Six short missions built from original records, with sources on every card. Read freely here — answering for
        saved progress and points happens in your account.
      </p>

      <div className="mt-6 space-y-4">
        {course.missions.map((mission, missionIndex) => (
          <Card key={mission.id} className="p-6">
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2">
                <span className="num text-caption font-extrabold text-ink-muted">0{missionIndex + 1}</span>
                <span>
                  <span className="block text-title">{mission.title}</span>
                  <span className="block text-caption font-bold text-ink-soft">{mission.invitation}</span>
                </span>
              </summary>
              <div className="mt-4 space-y-5 border-t-2 border-line pt-4">
                {mission.cards.map(card => (
                  <article key={card.id}>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-title">{card.title}</h3>
                      {card.historicalDate && <span className="num text-caption font-bold text-ink-muted">{card.historicalDate}</span>}
                    </div>
                    <p className="mt-1 max-w-prose text-body text-ink-soft">{card.story}</p>
                    {card.note && <p className="mt-1 max-w-prose text-caption font-bold text-ink-soft">{card.note}</p>}
                    <p className="mt-2 text-caption font-bold text-ink-soft">{card.question.prompt}</p>
                    <ul className="mt-1 space-y-1 text-caption text-ink-muted">
                      {card.question.choices.map(choice => (
                        <li key={choice.id}>{choice.text}</li>
                      ))}
                    </ul>
                    {card.sources.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-caption">
                        {card.sources.map(source => (
                          <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center font-bold text-brand-text underline underline-offset-2">
                            {source.label}
                            <Icon name="outward" size={12} />
                          </a>
                        ))}
                      </p>
                    )}
                    {card.discoveries.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {card.discoveries.map(d => (
                          <p key={d.id} className="text-caption text-ink-muted">
                            <strong className="text-ink-soft">{d.title}.</strong> {d.note}
                          </p>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </details>
          </Card>
        ))}

        {course.challenges.length > 0 && (
          <Card className="p-6">
            <h3 className="text-title">Challenges</h3>
            <div className="mt-3 space-y-3">
              {course.challenges.map(challenge => (
                <div key={challenge.id}>
                  <p className="text-body font-extrabold">{challenge.title}</p>
                  <p className="text-caption font-bold text-ink-soft">{challenge.description}</p>
                  <p className="num text-caption text-ink-muted">{challenge.questions.length} questions</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        <SampleCheck course={course} />
      </div>
    </section>
  );
}
