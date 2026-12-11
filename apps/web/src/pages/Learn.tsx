import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { lessons, type Lesson } from '../lib/content';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { ReflectionForm } from '../components/ReflectionForm';
import { ActionLink, PageHeading, TextLink } from '../components/ui';
import { NotFound } from './YourSpace';

export function Learn() {
  const { state } = useLearning();
  const completed = state.completedLessonIds.length;

  return <>
    <PageHeading eyebrow="A LITTLE LEARNING" title="Small steps. Your pace.">A few minutes to understand an idea. A question to make it your own.</PageHeading>
    <section className="learning-summary" aria-label="Your learning progress"><span className="icon-tile"><Icon name="leaf" /></span><div><h2>{completed ? `${completed} ${completed === 1 ? 'lesson' : 'lessons'} completed. Something to build on.` : 'A good place to begin.'}</h2><p>{completed ? 'Your progress is saved in this browser. Come back whenever you are ready.' : 'No streak to maintain. No rush to finish. Start with what interests you.'}</p></div><span className="progress-count" aria-label={`${completed} of ${lessons.length} lessons completed`}>{completed}<span> / {lessons.length}</span></span></section>
    <div className="learn-workspace"><section className="panel lesson-catalog" aria-labelledby="lesson-catalog-heading"><div className="section-heading"><div><span className="eyebrow">THE FOUNDATIONS</span><h2 id="lesson-catalog-heading">Start with the basics.</h2></div><span className="tag">{lessons.length} lessons</span></div><ol className="lesson-grid">{lessons.map((lesson, index) => {
      const done = state.completedLessonIds.includes(lesson.id);
      return <li className={`lesson-card${done ? ' lesson-card-complete' : ''}`} key={lesson.id}><Link className="lesson-catalog-row" to={`/learn/${lesson.id}`}><span className="lesson-number" aria-hidden="true">{done ? <Icon name="check" /> : `0${index + 1}`}</span><div className="lesson-catalog-copy"><div className="lesson-catalog-meta"><span>{done ? 'Completed' : lesson.topic}</span><span className="lesson-meta"><Icon name="clock" />{lesson.minutes}</span></div><h3>{lesson.title}</h3><p>{lesson.description}</p><span className="lesson-catalog-action">{done ? 'Revisit lesson' : 'Explore this lesson'}<Icon name="arrow" /></span></div></Link></li>;
    })}</ol></section><aside className="panel learn-journal" aria-labelledby="learn-reflection-heading"><span className="icon-tile"><Icon name="note" /></span><h2 id="learn-reflection-heading">Make room for a thought.</h2><p className="muted">Notice an idea. Ask a question. Keep it for later.</p><ReflectionForm /><TextLink to="/your-space">Your saved reflections</TextLink></aside></div>
  </>;
}

function LessonContent({ lesson }: { lesson: Lesson }) {
  const { completeLesson, state } = useLearning();
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<'idle' | 'missing' | 'incorrect' | 'correct' | 'save-error'>('idle');
  const firstAnswer = useRef<HTMLInputElement>(null);
  const index = lessons.findIndex(item => item.id === lesson.id);
  const nextLesson = lessons[index + 1];

  function checkAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answer) { setResult('missing'); firstAnswer.current?.focus(); return; }
    if (answer !== lesson.correctAnswer) { setResult('incorrect'); return; }
    setResult(completeLesson(lesson.id) ? 'correct' : 'save-error');
  }

  return <div className="lesson-page">
    <Link className="back-link" to="/learn"><Icon name="back" />Back to Learn</Link>
    <PageHeading eyebrow={`${lesson.topic} / ${lesson.minutes}`} title={lesson.title}>{lesson.description}</PageHeading>
    <article className="panel lesson-article" aria-label={lesson.title}>{lesson.sections.map((section, sectionIndex) => <section className="lesson-section" key={section.title}><span className="lesson-section-number" aria-hidden="true">0{sectionIndex + 1}</span><div><h2>{section.title}</h2><p>{section.text}</p></div></section>)}</article>
    <section className="panel quiz-panel" aria-labelledby="quiz-heading"><span className="eyebrow">TRY A QUICK CHECK</span><h2 id="quiz-heading">Make the idea your own.</h2><form onSubmit={checkAnswer} noValidate><fieldset aria-describedby="quiz-feedback"><legend>{lesson.question}</legend>{lesson.answers.map((option, optionIndex) => <label className={`answer-option${answer === option.id ? ' is-selected' : ''}`} key={option.id}><input ref={optionIndex === 0 ? firstAnswer : undefined} type="radio" name="lesson-answer" value={option.id} checked={answer === option.id} onChange={() => { setAnswer(option.id); setResult('idle'); }} /><span>{option.text}</span></label>)}</fieldset><div id="quiz-feedback" className={`quiz-feedback ${result === 'correct' ? 'quiz-success' : ''}`} role="status">{result === 'missing' && 'Choose an answer, then check it.'}{result === 'incorrect' && 'Take another look. You can revisit the explanation above and try again.'}{result === 'save-error' && 'You have the right answer, but your progress was not saved. Allow browser storage, then try again.'}{result === 'correct' && <><Icon name="check" /><p><strong>That is it. A little more understanding.</strong>{lesson.explanation}<span className="caption">Lesson completed and saved on this device.</span></p></>}</div><div className="quiz-actions">{result !== 'correct' && <button className="button button-primary" type="submit">{result === 'save-error' ? 'Try saving again' : 'Check my understanding'}<Icon name="check" /></button>}{result === 'correct' && <ActionLink to={nextLesson ? `/learn/${nextLesson.id}` : '/learn'}>{nextLesson ? 'Explore the next idea' : 'Back to your learning'}</ActionLink>}{state.completedLessonIds.includes(lesson.id) && result !== 'correct' && <span className="caption">You have completed this lesson. Revisit it anytime.</span>}</div></form></section>
    <section className="panel" aria-labelledby="lesson-reflection-heading"><h2 id="lesson-reflection-heading">Keep a thought for later.</h2><ReflectionForm prompt={lesson.reflection} /></section>
  </div>;
}

export function LessonDetail() {
  const { lessonId } = useParams();
  const lesson = lessons.find(item => item.id === lessonId);
  return lesson ? <LessonContent key={lesson.id} lesson={lesson} /> : <NotFound />;
}
