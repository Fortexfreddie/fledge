import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  getNotebook,
  mapLearningError,
  removeNotebookNote,
  saveNotebookNote,
  type NotebookEntry
} from '../lib/learning';
import { newIdempotencyKey } from '../lib/trading';
import { useAuth } from './AuthProvider';
import { Button, Card, Eyebrow } from './ui';

function NotebookEntryCard({ entry, onChanged }: { entry: NotebookEntry; onChanged: () => void }) {
  const [note, setNote] = useState(entry.note);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const keyRef = useRef<string | null>(null);
  const payloadRef = useRef('');

  const save = async () => {
    setError('');
    setStatus('');
    const payload = `${entry.itemId}:${entry.version}:${note}`;
    if (payloadRef.current !== payload) {
      keyRef.current = newIdempotencyKey();
      payloadRef.current = payload;
    }
    setPending(true);
    try {
      await saveNotebookNote(entry.itemId, entry.contentVersion, note, entry.version, keyRef.current ?? newIdempotencyKey());
      keyRef.current = null;
      payloadRef.current = '';
      setStatus('Saved to your account notebook.');
      onChanged();
    } catch (err) {
      const mapped = mapLearningError(err);
      setError(`${mapped.title} ${mapped.message}`);
      if (mapped.title === 'This changed just now.') onChanged();
    } finally {
      setPending(false);
    }
  };

  const remove = async () => {
    setError('');
    setPending(true);
    try {
      keyRef.current ??= newIdempotencyKey();
      await removeNotebookNote(entry.itemId, entry.version, keyRef.current);
      onChanged();
    } catch (err) {
      const mapped = mapLearningError(err);
      setError(`${mapped.title} ${mapped.message}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-title">{entry.title}</h3>
        <span className="text-caption font-bold text-ink-muted">{entry.missionId}</span>
      </div>
      {entry.authoredNote && <p className="mt-1 max-w-prose text-caption text-ink-muted">{entry.authoredNote}</p>}
      <label className="mt-3 block text-caption font-extrabold text-ink-soft" htmlFor={`note-${entry.itemId}`}>
        Your note
        <textarea
          id={`note-${entry.itemId}`}
          className="field mt-1 resize-y"
          rows={3}
          maxLength={1000}
          value={note}
          onChange={e => setNote(e.target.value)}
        />
      </label>
      <p className="num mt-1 text-right text-caption text-ink-muted">{note.length}/1,000</p>
      {error && <p className="mt-1 text-caption font-bold text-loss" role="alert">{error}</p>}
      {status && <p className="mt-1 text-caption font-bold text-brand-text" role="status">{status}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => void save()}>
          {pending ? 'Saving…' : 'Save note'}
        </Button>
        <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => void remove()}>
          Remove
        </Button>
      </div>
    </Card>
  );
}

/** Account notebook (signed-in): cards saved from the server course. Device reflections stay separate below. */
export function ServerNotebook() {
  const auth = useAuth();
  const [entries, setEntries] = useState<NotebookEntry[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await getNotebook();
      setEntries(res.entries);
    } catch (err) {
      setError(mapLearningError(err).message);
    }
  }, []);

  useEffect(() => {
    if (auth.status === 'signedin') void load();
  }, [auth.status, load]);

  if (auth.status !== 'signedin') return null;

  return (
    <Card className="mt-8 p-6 lg:col-span-2">
      <Eyebrow>Account notebook</Eyebrow>
      <h2 className="mt-1 text-title">Saved from your course cards.</h2>
      <p className="mt-1 text-caption text-ink-muted">These notes live on your account. Device reflections below stay in this browser only.</p>
      {error && !entries && (
        <p className="mt-3 text-caption font-bold text-loss" role="alert">
          {error}{' '}
          <button type="button" className="font-extrabold text-brand-text underline underline-offset-2" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!entries && !error && <p className="mt-3 text-caption font-bold text-ink-soft">Loading your account notebook…</p>}
      {entries && entries.length === 0 && (
        <p className="mt-3 text-caption font-bold text-ink-soft">
          Nothing saved yet. Open a course card on the Learn page and save a note there.{' '}
          <Link to="/learn" className="font-extrabold text-brand-text underline underline-offset-2">
            Go to the course
          </Link>
        </p>
      )}
      <div className="mt-4 space-y-4">
        {(entries ?? []).map(entry => (
          <NotebookEntryCard key={`${entry.itemId}:${entry.version}`} entry={entry} onChanged={() => void load()} />
        ))}
      </div>
    </Card>
  );
}
