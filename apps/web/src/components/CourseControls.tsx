import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { startAttempt, type LearningQuestion, type LearningSource, type StartLearningAttempt } from '../lib/learningApi';
import { useCourse, useLearningCommand } from './CourseProvider';
import { useSession } from './SessionProvider';
import { Icon } from './Icon';
import { Button, cx } from './ui';

export const coursePath = '/learn/crypto';
export const courseLink = 'inline-flex min-h-11 items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2';

export function CourseHeading({ children }: { children: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${children} | Fledge`;
    heading.current?.focus({ preventScroll: true });
  }, [children]);
  return <h1 ref={heading} tabIndex={-1} className="mt-2 text-heading focus:outline-none sm:text-display">{children}</h1>;
}

export function BackLink({ to = coursePath, children = 'Back to course' }: { to?: string; children?: string }) {
  return <Link to={to} className={courseLink}><Icon name="back" size={14} />{children}</Link>;
}

export function SignInForCourse() {
  const { session, refresh } = useSession();
  if (session.status === 'restoring') return <p className="text-caption" role="status">Checking your sign-in…</p>;
  if (session.status === 'unavailable') return <ReadStatus error={session.message} reload={refresh} />;
  return (
    <div className="text-caption text-ink-soft">
      <p>{session.status === 'expired' ? 'Your session ended. Sign in to continue.' : 'Sign in to save course progress, earn XP and keep notes in your account.'}</p>
      <Link className={courseLink} state={{ fromCourse: true }} to="/sign-in">Sign in <Icon name="arrow" size={14} /></Link>
    </div>
  );
}

export function ReadStatus({ error, reload }: { error?: string; reload: () => void }) {
  return error ? (
    <div>
      <p role="alert" className="text-caption font-bold text-ink-soft">{error}</p>
      <Button variant="secondary" className="mt-3" onClick={reload}><Icon name="refresh" size={16} />Try again</Button>
    </div>
  ) : <p role="status" className="text-caption text-ink-soft">Loading…</p>;
}

export function CommandError({ failure }: Pick<ReturnType<typeof useLearningCommand>, 'failure'>) {
  if (!failure) return null;
  return (
    <div className="mt-3">
      <p role="alert" className="text-caption font-extrabold text-loss">{failure.message}</p>
      {failure.retry && <Button className="mt-3" variant="secondary" onClick={failure.retry}>Try again</Button>}
    </div>
  );
}

export function StartButton({ input, children, secondary = false }: { input: StartLearningAttempt; children: ReactNode; secondary?: boolean }) {
  const { scope } = useCourse();
  const { run, busy, locked, failure } = useLearningCommand();
  const navigate = useNavigate();
  if (!scope) return null;
  return (
    <div>
      <Button variant={secondary ? 'secondary' : 'primary'} disabled={locked}
        onClick={() => void run(startAttempt(scope, input), attempt => {
          // History stores only a route. Always restore the current owned version, including after a replay.
          void navigate(`${coursePath}/attempts/${attempt.attemptId}`);
        })}>
        {busy ? 'Opening…' : children}
      </Button>
      <CommandError failure={failure} />
    </div>
  );
}

export function Sources({ sources }: { sources: LearningSource[] }) {
  if (!sources.length) return null;
  return (
    <details className="mt-2">
      <summary className="min-h-11 cursor-pointer py-3 text-caption font-extrabold text-brand-text">Sources ({sources.length})</summary>
      <ul>
        {sources.map(({ url, label }, index) => (
          <li key={index}>
            <a href={url} className={courseLink} target="_blank" rel="noopener noreferrer">
              {label} <Icon name="outward" size={14} /><span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Quiz({ question, answer, hint, lastChoice, locked, feedback, children }: {
  question: LearningQuestion;
  answer: (choiceId: string) => void;
  hint?: () => void;
  lastChoice?: string | null;
  locked: boolean;
  feedback?: string | null;
  children?: ReactNode;
}) {
  const id = useId();
  const first = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(lastChoice ?? '');
  const [missing, setMissing] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (selected) answer(selected);
    else {
      setMissing(true);
      first.current?.focus();
    }
  }
  return (
    <form className="mt-3" onSubmit={submit} noValidate>
      <fieldset aria-describedby={id} disabled={locked} className="min-w-0">
        <legend className="text-body font-extrabold">{question.prompt}</legend>
        <div className="mt-3 space-y-2">
          {question.choices.map((option, index) => (
            <label key={option.id} className={cx(
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3 text-caption font-bold transition-colors',
              selected === option.id ? 'border-learn bg-learn-tint text-learn-text' : 'border-line bg-white text-ink'
            )}>
              <input type="radio" name="answer" value={option.id} className="mt-0.5 shrink-0" ref={index ? undefined : first}
                checked={selected === option.id} onChange={() => { setSelected(option.id); setMissing(false); }} />
              <span>{option.text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p id={id} role="status" className="mt-3 text-caption font-bold text-ink-soft">
        {missing ? 'Choose an answer, then check it.' : feedback}
      </p>
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={locked}>Check answer <Icon name="check" size={16} /></Button>
        {hint && <Button disabled={locked} variant="ghost" onClick={() => { setMissing(false); hint(); }}><Icon name="help" size={16} />Hint</Button>}
      </div>
    </form>
  );
}
