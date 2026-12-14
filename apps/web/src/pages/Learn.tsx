import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { lessons } from '../lib/lessons';
import type { Lesson } from '../lib/content';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { useCourse } from '../components/CourseProvider';
import { LessonPath } from '../components/LessonPath';
import { Pip } from '../components/Pip';
import { usePip } from '../components/PipProvider';
import { ReflectionForm } from '../components/ReflectionForm';
import { Button, ButtonLink, Card, Chip, Eyebrow, SectionHeading, cx } from '../components/ui';
import { NotFound } from './YourSpace';

export function Learn() {
  const { state } = useLearning();
  const { home, scope } = useCourse();
  const completed = state.completedLessonIds.length;
  const current = lessons.find(lesson => !state.completedLessonIds.includes(lesson.id));

  const steps = lessons.map(lesson => ({
    id: lesson.id,
    title: lesson.title,
    state: state.completedLessonIds.includes(lesson.id) ? ('done' as const) : lesson.id === current?.id ? ('current' as const) : ('locked' as const)
  }));

  return (
    <>
      <header>
        <Eyebrow>A little learning</Eyebrow>
        <h1 className="mt-2 text-display">Small steps. Your pace.</h1>
        <p className="mt-4 max-w-2xl text-body text-ink-soft">
          A few minutes to understand an idea. A question to make it your own.
        </p>
      </header>

      <Card className="mt-8 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-title">
              {completed ? `${completed} ${completed === 1 ? 'lesson' : 'lessons'} completed. Something to build on.` : 'A good place to begin.'}
            </h2>
            <p className="mt-1 text-caption font-bold text-ink-soft">
              {completed
                ? 'Your progress is saved in this browser. Come back whenever you are ready.'
                : 'No streak to maintain. No rush to finish. Start with what interests you.'}
            </p>
          </div>
          <p className="num text-num-md" aria-label={`${completed} of ${lessons.length} lessons completed`}>
            {completed}
            <span className="text-ink-muted"> / {lessons.length}</span>
          </p>
        </div>
        <div className="mt-5">
          <LessonPath steps={steps} />
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <SectionHeading title="Start with the basics." action={<Chip tone="learn">{lessons.length} lessons</Chip>} />
          <ol className="mt-4 border-t-2 border-line">
            {lessons.map((lesson, index) => {
              const done = state.completedLessonIds.includes(lesson.id);
              return (
                <li key={lesson.id}>
                  <Link
                    to={`/learn/${lesson.id}`}
                    className="flex items-start gap-4 border-b-2 border-line py-4 transition-colors hover:bg-surface"
                  >
                    <span
                      className={cx(
                        'grid size-11 shrink-0 place-items-center rounded-full border-2 text-caption font-extrabold',
                        done ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-surface text-ink-soft'
                      )}
                      aria-hidden="true"
                    >
                      {done ? <Icon name="check" size={18} /> : `0${index + 1}`}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-caption font-bold text-ink-soft">
                        <span>{done ? 'Completed' : lesson.topic}</span>
                        <span className="inline-flex items-center gap-1">
                          <Icon name="clock" size={14} />
                          {lesson.minutes}
                        </span>
                      </span>
                      <span className="mt-1 block text-body font-extrabold leading-tight">{lesson.title}</span>
                      <span className="mt-1 block text-caption text-ink-soft">{lesson.description}</span>
                      <span className="mt-2 inline-flex items-center gap-1 text-caption font-extrabold text-brand-text">
                        {done ? 'Revisit lesson' : 'Explore this lesson'}
                        <Icon name="arrow" size={14} />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <div className="mt-6">
            <Eyebrow tone="learn">More to explore</Eyebrow>
            <h2 className="mt-1 text-title">Crypto, from the beginning</h2>
            <p className="mt-1 text-caption font-bold text-ink-soft">
              {scope ? 'Course progress and XP are saved to your account. The basics above stay in this browser.' : 'Follow the story of Bitcoin, explore six missions or try a sample question.'}
            </p>
            <ButtonLink to="/learn/crypto" className="mt-4">
              {home?.continueAttempt ? 'Continue learning' : 'Explore course'} <Icon name="arrow" size={16} />
            </ButtonLink>
          </div>
        </Card>

        <Card className="p-6">
          <Icon name="note" size={22} className="text-learn-text" />
          <h2 className="mt-2 text-title">Make room for a thought.</h2>
          <p className="mt-1 text-caption font-bold text-ink-soft">Notice an idea. Ask a question. Keep it for later.</p>
          <ReflectionForm className="mt-4" />
          <Link to="/your-space" className="mt-4 inline-flex items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2">
            Your saved reflections
            <Icon name="arrow" size={14} />
          </Link>
        </Card>
      </div>
    </>
  );
}

function LessonContent({ lesson }: { lesson: Lesson }) {
  const { completeLesson, state } = useLearning();
  const pip = usePip();
  const navigate = useNavigate();
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<'idle' | 'missing' | 'incorrect' | 'correct' | 'save-error'>('idle');
  const [revealed, setRevealed] = useState(false);
  const [outlinedId, setOutlinedId] = useState<string | null>(null);
  const firstAnswer = useRef<HTMLInputElement>(null);
  const wrongCountRef = useRef(0);
  const idleSentRef = useRef(false);
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const index = lessons.findIndex(item => item.id === lesson.id);
  const nextLesson = lessons[index + 1];

  useEffect(() => {
    const minutes = Number.parseInt(lesson.minutes, 10);
    pip.emit('lesson-open', {
      mood: 'curious',
      text: `This one takes about ${Number.isFinite(minutes) ? minutes : 3} minutes.`
    });
  }, [lesson.id]);

  // Pupils look toward the section in view (no text, no budget cost).
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const rect = entry.boundingClientRect;
          const dx = ((rect.left + rect.width / 2) / Math.max(1, window.innerWidth) - 0.5) * 2;
          const dy = ((rect.top + rect.height / 2) / Math.max(1, window.innerHeight) - 0.5) * 2;
          pip.look(dx * 3, dy * 3);
        }
      },
      { rootMargin: '-35% 0px -35% 0px' }
    );
    sectionRefs.current.forEach(el => observer.observe(el));
    return () => {
      observer.disconnect();
      pip.clearLook();
    };
  }, [lesson.id]);

  // Idle 45s in a lesson: one gentle nudge.
  useEffect(() => {
    let timer = window.setTimeout(fire, 45000);
    function fire() {
      if (!idleSentRef.current) {
        idleSentRef.current = true;
        pip.emit('lesson-idle', {
          mood: 'thinking',
          text: 'Stuck? I can explain this section more simply.'
        });
      }
    }
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fire, 45000);
    };
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [lesson.id]);

  function outlineSection(sectionId: string) {
    setOutlinedId(sectionId);
    const el = sectionRefs.current.get(sectionId);
    el?.scrollIntoView({ block: 'center', behavior: 'auto' });
    window.setTimeout(() => setOutlinedId(current => (current === sectionId ? null : current)), 6000);
  }

  function checkAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answer) {
      setResult('missing');
      firstAnswer.current?.focus();
      return;
    }
    if (answer !== lesson.correctAnswer) {
      setResult('incorrect');
      wrongCountRef.current += 1;
      const chosen = lesson.answers.find(option => option.id === answer);
      if (wrongCountRef.current === 1 && chosen?.whyNot) {
        pip.emit('lesson-wrong-1', { mood: 'thinking', text: chosen.whyNot, force: true });
      } else if (wrongCountRef.current === 2) {
        pip.emit('lesson-wrong-2', {
          mood: 'thinking',
          text: 'Good try — the idea is in the lesson. Want me to show you where?',
          force: true,
          actions: [{ label: 'Show me where', onClick: () => outlineSection(lesson.answerSectionId) }]
        });
      } else if (wrongCountRef.current >= 3) {
        pip.emit('lesson-wrong-3', {
          mood: 'curious',
          text: 'Still tricky? I can show you the exact section that teaches this.',
          force: true,
          actions: [
            {
              label: 'Show me the answer',
              onClick: () => {
                outlineSection(lesson.answerSectionId);
                setRevealed(true);
              }
            }
          ]
        });
      }
      return;
    }
    const saved = completeLesson(lesson.id);
    setResult(saved ? 'correct' : 'save-error');
    if (saved) {
      pip.emit('lesson-correct', {
        mood: 'happy',
        text: lesson.recap,
        force: true,
        actions: [
          ...(nextLesson ? [{ label: 'Next lesson', onClick: () => void navigate(`/learn/${nextLesson.id}`) }] : []),
          { label: lesson.tryIt.label, onClick: () => void navigate(lesson.tryIt.path) }
        ]
      });
    }
  }

  return (
    <div>
      <Link to="/learn" className="inline-flex items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2">
        <Icon name="back" size={14} />
        Back to Learn
      </Link>
      <header className="mt-4">
        <Eyebrow>
          {lesson.topic} / {lesson.minutes}
        </Eyebrow>
        <h1 className="mt-2 text-heading">{lesson.title}</h1>
        <p className="mt-2 max-w-2xl text-body text-ink-soft">{lesson.description}</p>
      </header>

      <div className="mt-6 grid grid-cols-1 gap-6 [overflow-wrap:anywhere] lg:grid-cols-3">
        <article className="card p-6 lg:col-span-2">
          {lesson.sections.map((section, sectionIndex) => (
            <section
              key={section.id}
              ref={el => {
                if (el) sectionRefs.current.set(section.id, el);
                else sectionRefs.current.delete(section.id);
              }}
              className={cx(
                'flex gap-4 border-b-2 border-line py-4 first:pt-0 last:border-0 last:pb-0',
                outlinedId === section.id && 'pip-tour-outline'
              )}
            >
              <span className="num shrink-0 text-caption font-extrabold text-ink-muted" aria-hidden="true">
                0{sectionIndex + 1}
              </span>
              <div>
                <h2 className="text-title">{section.title}</h2>
                <p className="mt-1 text-body text-ink-soft">{section.text}</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mt-1 -ml-2"
                  onClick={() => pip.emit('lesson-explain', { mood: 'explain', text: section.simpler, force: true })}
                >
                  <Icon name="help" size={14} />
                  Pip, explain this
                </button>
              </div>
            </section>
          ))}
        </article>

        <div className="space-y-6">
          <Card className="p-6">
            <Eyebrow>Try a quick check</Eyebrow>
            <h2 className="mt-1 text-title">Make the idea your own.</h2>
            <form className="mt-4" onSubmit={checkAnswer} noValidate>
              <fieldset aria-describedby="quiz-feedback">
                <legend className="text-body font-extrabold">{lesson.question}</legend>
                <div className="mt-3 space-y-2">
                  {lesson.answers.map((option, optionIndex) => (
                    <label
                      key={option.id}
                      className={cx(
                        'flex cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3 text-caption font-bold transition-colors',
                        answer === option.id ? 'border-learn bg-learn-tint text-learn-text' : 'border-line bg-white text-ink'
                      )}
                    >
                      <input
                        ref={optionIndex === 0 ? firstAnswer : undefined}
                        type="radio"
                        name="lesson-answer"
                        value={option.id}
                        checked={answer === option.id}
                        className="mt-0.5"
                        onChange={() => {
                          setAnswer(option.id);
                          setResult('idle');
                        }}
                      />
                      <span>{option.text}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div id="quiz-feedback" className="mt-3 text-caption font-bold text-ink-soft" role="status">
                {result === 'missing' && 'Choose an answer, then check it.'}
                {result === 'incorrect' && 'Take another look. You can revisit the explanation above and try again.'}
                {result === 'incorrect' && revealed && (
                  <span className="mt-1 block rounded-control border-2 border-learn bg-learn-tint px-3 py-2 text-learn-text">
                    {lesson.explanation}
                  </span>
                )}
                {result === 'save-error' &&
                  'You have the right answer, but your progress was not saved. Allow browser storage, then try again.'}
                {result === 'correct' && (
                  <div className="flex items-start gap-3 rounded-control border-2 border-brand bg-brand-tint p-4 text-ink">
                    <Pip size={56} mood="happy" className="shrink-0" />
                    <div>
                      <p className="text-body font-extrabold">That is it. A little more understanding.</p>
                      <p className="mt-1 text-caption font-bold text-ink-soft">{lesson.explanation}</p>
                      <p className="mt-1 text-caption text-ink-muted">Lesson completed and saved on this device.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {result !== 'correct' && (
                  <Button type="submit">
                    {result === 'save-error' ? 'Try saving again' : 'Check my understanding'}
                    <Icon name="check" size={16} />
                  </Button>
                )}
                {result === 'correct' && (
                  <ButtonLink to={nextLesson ? `/learn/${nextLesson.id}` : '/learn'}>
                    {nextLesson ? 'Explore the next idea' : 'Back to your learning'}
                    <Icon name="arrow" size={16} />
                  </ButtonLink>
                )}
                {state.completedLessonIds.includes(lesson.id) && result !== 'correct' && (
                  <span className="text-caption font-bold text-ink-soft">You have completed this lesson. Revisit it anytime.</span>
                )}
              </div>
            </form>
          </Card>

          <Card className="p-6">
            <h2 className="text-title">Keep a thought for later.</h2>
            <div className="mt-3 flex flex-wrap gap-2" aria-label="Sentence starters">
              {lesson.starters.map(starter => (
                <button
                  key={starter}
                  type="button"
                  className="pill"
                  onClick={() => window.dispatchEvent(new CustomEvent('reflection:insert', { detail: { text: starter } }))}
                >
                  {starter}
                </button>
              ))}
            </div>
            <ReflectionForm className="mt-4" prompt={lesson.reflection} />
          </Card>
        </div>
      </div>
    </div>
  );
}

export function LessonDetail() {
  const { lessonId } = useParams();
  const lesson = lessons.find(item => item.id === lessonId);
  return lesson ? <LessonContent key={lesson.id} lesson={lesson} /> : <NotFound />;
}
