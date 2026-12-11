import { useId, useState, type FormEvent } from 'react';
import { useLearning } from './LearningProvider';
import { Icon } from './Icon';

export function ReflectionForm({ prompt = 'What is one thing you noticed or want to understand?' }: { prompt?: string }) {
  const fieldId = useId();
  const { addReflection } = useLearning();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const issue = addReflection(text);
    setError(issue);
    setSaved(!issue);
    if (!issue) setText('');
    else document.getElementById(fieldId)?.focus();
  }

  return <form className="reflection-form" onSubmit={submit} noValidate>
    <label htmlFor={fieldId}>{prompt}</label>
    <textarea id={fieldId} name="reflection" rows={3} maxLength={1000} placeholder="I wonder why..." value={text} onChange={event => { setText(event.target.value); setError(''); setSaved(false); }} aria-describedby={`${fieldId}-help${error ? ` ${fieldId}-error` : ''}`} aria-invalid={error ? true : undefined} />
    <p className="caption" id={`${fieldId}-help`}>Saved only in this browser. No account or sharing. {text.length}/1,000 characters.</p>
    <p className="form-message form-error" id={`${fieldId}-error`} role="alert">{error}</p>
    <div className="form-footer"><button className="button button-secondary" type="submit"><Icon name="lock" />Save reflection</button><p className="form-message success" role="status">{saved ? 'Reflection saved on this device.' : ''}</p></div>
  </form>;
}
