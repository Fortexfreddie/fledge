import { Link } from 'react-router';
import { lessons } from '../lib/content';
import { useLearning } from './LearningProvider';
import { Icon } from './Icon';

export function LearningPath() {
  const { state } = useLearning();
  return <section className="learning-path" aria-labelledby="learning-path-heading">
    <div className="section-heading"><h2 id="learning-path-heading">Your learning path</h2><Link className="small-link" to="/learn" aria-label="View all lessons"><Icon name="outward" /></Link></div>
    <ol className="learning-path-list">{lessons.map((lesson, index) => {
      const completed = state.completedLessonIds.includes(lesson.id);
      return <li key={lesson.id}><Link className={`learning-path-row${completed ? ' is-complete' : ''}`} to={`/learn/${lesson.id}`}>
        <span className="path-number" aria-hidden="true">{completed ? <Icon name="check" /> : String(index + 1).padStart(2, '0')}</span>
        <span className="path-copy"><strong>{lesson.title}</strong><span>{completed ? 'Completed' : `${lesson.topic} / ${lesson.minutes}`}</span></span>
        <Icon name="chevron" />
      </Link></li>;
    })}</ol>
    <div className="learning-progress"><div className="progress-marks" aria-hidden="true">{lessons.map(lesson => <span key={lesson.id} className={state.completedLessonIds.includes(lesson.id) ? 'is-complete' : ''} />)}</div><span className="caption">{state.completedLessonIds.length} of {lessons.length} lessons completed</span></div>
  </section>;
}
