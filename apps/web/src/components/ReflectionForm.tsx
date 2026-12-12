import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLearning } from './LearningProvider';
import { Icon } from './Icon';
import { Button, Toast, cx } from './ui';

export function ReflectionForm({
  prompt = 'What is one thing you noticed or want to understand?',
  prefillToken = 0,
  prefillText = '',
  className = '',
  instrumentId
}: {
  prompt?: string;
  prefillToken?: number;
  prefillText?: string;
  className?: string;
  instrumentId?: string;
}) {
  const fieldId = useId();
  const helpId = `${fieldId}-help`;
  const errorId = `${fieldId}-error`;
  const { addReflection } = useLearning();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const lastPrefill = useRef(0);

  useEffect(() => {
    if (prefillToken === 0 || prefillToken === lastPrefill.current) return;
    lastPrefill.current = prefillToken;
    setText(prefillText);
    field.current?.focus();
  }, [prefillToken, prefillText]);

  // Sentence-starter chips (lesson page) insert text only; the learner writes the thought.
  useEffect(() => {
    const onInsert = (event: Event) => {
      const starter = String(((event as CustomEvent).detail?.text ?? '') as string);
      if (!starter) return;
      setText(current => {
        const next = `${current}${current && !/\s$/.test(current) ? ' ' : ''}${starter} `;
        return next.slice(0, 1000);
      });
      field.current?.focus();
    };
    window.addEventListener('reflection:insert', onInsert);
    return () => window.removeEventListener('reflection:insert', onInsert);
  }, []);

  useEffect(() => {
    const onFocus = () => {
      field.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
      field.current?.focus();
    };
    window.addEventListener('reflection:focus', onFocus);
    return () => window.removeEventListener('reflection:focus', onFocus);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const issue = addReflection(text, instrumentId);
    setError(issue);
    if (issue) {
      field.current?.focus();
      return;
    }
    setText('');
    setToast('Reflection saved in this browser.');
    window.dispatchEvent(new CustomEvent('pip:reflection-saved'));
  }

  return (
    <form className={className} onSubmit={submit} noValidate>
      <label htmlFor={fieldId} className="block text-body font-extrabold text-ink">
        {prompt}
      </label>
      <textarea
        ref={field}
        id={fieldId}
        name="reflection"
        rows={4}
        maxLength={1000}
        placeholder="I wonder why…"
        value={text}
        className="field mt-2 resize-y"
        aria-describedby={cx(helpId, error && errorId)}
        aria-invalid={error ? true : undefined}
        onChange={event => {
          setText(event.target.value);
          setError('');
        }}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-caption text-ink-soft">
        <p id={helpId}>Saved only in this browser. No account or sharing.</p>
        <p className="num">{text.length}/1,000 characters</p>
      </div>
      <p id={errorId} role="alert" className="text-caption font-extrabold text-loss">
        {error}
      </p>
      <Button type="submit" className="mt-3">
        <Icon name="check" size={16} />
        Save reflection
      </Button>
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </form>
  );
}
