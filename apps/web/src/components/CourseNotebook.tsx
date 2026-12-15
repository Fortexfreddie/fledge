import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getNotebook, notebookAction, type LearningCard, type LearningNotebookAction, type LearningNotebookEntry } from '../lib/learningApi';
import { CommandError, courseLink, coursePath, ReadStatus, Sources, StartButton } from './CourseControls';
import { useCourse, useLearningCommand, useLearningRead } from './CourseProvider';
import { Icon } from './Icon';
import { Button, Card, Chip } from './ui';
import { useLearning } from './LearningProvider';

export function useNotebook(enabled = true) {
  const { scope } = useCourse();
  const load = useCallback((signal: AbortSignal) => scope ? getNotebook(scope, signal) : Promise.resolve(new Map<string, LearningNotebookEntry>()), [scope]);
  const read = useLearningRead(scope && enabled ? load : null);
  const [changes, setChanges] = useState(new Map<string, { entry: LearningNotebookEntry | null; version: number; keepEditor: boolean }>());
  const entries = new Map(read.data);
  const rows = new Map(read.data);
  for (const [key, change] of changes) {
    if (change.entry) {
      entries.set(key, change.entry);
      rows.set(key, change.entry);
    } else {
      entries.delete(key);
      // Keep only the public context of a removed row while the learner decides
      // what to do with their unsaved edit. It no longer counts as saved.
      const row = rows.get(key);
      if (row && change.keepEditor) rows.set(key, { ...row, note: '' });
      else rows.delete(key);
    }
  }
  function update(id: string, entry: LearningNotebookEntry | null, version: number, keepEditor = false) {
    setChanges(current => new Map(current).set(id, { entry, version, keepEditor }));
  }
  return { ...read, entries, rows, update, version: (id: string) => changes.get(id)?.version ?? entries.get(id)?.version ?? 0 };
}

type Notebook = ReturnType<typeof useNotebook>;

export function NoteEditor({ book, itemId, contentVersion, title, onRemoved }: {
  book: Notebook;
  itemId: string;
  contentVersion: string;
  title: string;
  onRemoved?: (title: string) => void;
}) {
  const { scope } = useCourse();
  const entry = book.entries.get(itemId);
  const [note, setNote] = useState(entry?.note ?? '');
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState<number | null>(null);
  const [validation, setValidation] = useState('');
  const characters = [...note.trim()].length;
  const field = useRef<HTMLTextAreaElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const id = useId();
  const { run, locked, busy, failure, clear } = useLearningCommand();
  if (!scope) return null;

  const conflictVersion = failure?.code === 'LEARNING_NOTEBOOK_CHANGED' ? failure.currentVersion : conflict;
  const stale = failure?.code === 'LEARNING_NOTEBOOK_CHANGED' || conflict !== null;
  function close() {
    setEditing(false);
    setRemoving(false);
    setConflict(null);
    setValidation('');
    clear();
    requestAnimationFrame(() => actions.current?.querySelector('button')?.focus({ preventScroll: true }));
  }
  function submit(input: LearningNotebookAction) {
    if (!scope || locked || stale) return;
    setMessage('');
    void run(notebookAction(scope, input), result => {
      // An idempotent replay can return a newer edit or removal, not the original text.
      if (result.version !== input.expectedVersion + 1) {
        setConflict(result.version);
        return;
      }
      book.update(itemId, result.entry, result.version);
      setNote(result.entry?.note ?? '');
      close();
      if (result.entry) setMessage('Saved to your account.');
      else {
        setMessage('Removed from your notebook.');
        onRemoved?.(title);
      }
    });
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (characters > 1000) {
      setValidation('Keep your note to 1,000 characters or fewer.');
      field.current?.focus();
      return;
    }
    submit({ contractVersion: '1', type: 'save', itemId, contentVersion, note, expectedVersion: book.version(itemId) });
  }
  function compare() {
    if (!scope) return;
    setConflict(conflictVersion ?? 0);
    void run(signal => getNotebook(scope, signal), latest => {
      const saved = latest.get(itemId) ?? null;
      const version = saved?.version ?? conflictVersion;
      if (version == null) {
        setMessage('We couldn’t check the latest version. Keep your draft and reopen the story.');
        return;
      }
      book.update(itemId, saved, version, editing);
      setConflict(null);
      setRemoving(false);
      if (!editing) setNote(saved?.note ?? '');
      setMessage(saved ? 'Latest note shown. Check it before making another change.' : 'This note was removed. Save again only if you want it back.');
    });
  }
  return (
    <div className="mt-2" ref={actions}>
      {entry && !stale && (
        <div className="mb-2 text-caption text-ink-soft">
          <p className="font-extrabold text-brand-text"><Icon name="check" size={16} className="mr-1 inline" />Saved to your notebook</p>
          {entry.note && <p className="mt-2 whitespace-pre-wrap text-body text-ink">{entry.note}</p>}
        </div>
      )}
      {editing ? (
        <form onSubmit={save} noValidate>
          <label htmlFor={id} className="block text-body font-extrabold">Your note (optional)</label>
          <textarea id={id} ref={field} rows={3} className="field mt-2 scroll-mb-32 resize-y" autoFocus value={note}
            aria-describedby={`${id}-help ${id}-error`} aria-invalid={!!validation} disabled={locked} autoComplete="off"
            onChange={event => { setNote(event.target.value); setValidation(''); }} />
          <div id={`${id}-help`} className="mt-2 flex flex-wrap justify-between gap-2 text-caption text-ink-soft">
            <span>Private to your account.</span><span className="num">{characters}/1,000 characters</span>
          </div>
          <p id={`${id}-error`} role="alert" className="text-caption font-extrabold text-loss">{validation}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="submit" disabled={locked || stale}>{busy ? 'Working…' : 'Save note'}</Button>
            <Button variant="ghost" disabled={locked || stale} onClick={() => {
              if (!entry && onRemoved) book.update(itemId, null, book.version(itemId));
              setNote(entry?.note ?? '');
              setMessage('');
              close();
            }}>Cancel</Button>
          </div>
        </form>
      ) : removing ? (
        <div className="rounded-control border-2 border-loss bg-loss-tint p-4">
          <p className="text-caption font-extrabold text-loss">Remove this item and its note from your account?</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="danger" disabled={locked || stale} onClick={() => submit({ contractVersion: '1', itemId, type: 'remove', expectedVersion: book.version(itemId) })}>
              {busy ? 'Working…' : 'Remove note'}
            </Button>
            <Button autoFocus variant="secondary" disabled={locked || stale} onClick={close}>Keep it</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className={courseLink} onClick={() => { setMessage(''); setEditing(true); }}>
            <Icon name="note" size={16} />{entry ? 'Edit note' : 'Save to notebook'}
          </button>
          {entry && <button type="button" className={courseLink} onClick={() => { setMessage(''); setRemoving(true); }}>
            <Icon name="trash" size={16} />Remove
          </button>}
        </div>
      )}
      <p className="text-caption font-extrabold text-brand-text not-empty:mt-3" role="status">{message}</p>
      <CommandError failure={failure} />
      {stale && !locked && (
        <div className="mt-3">
          {!failure && <p role="alert" className="text-caption font-bold text-ink-soft">This note has changed since your request.</p>}
          <Button variant="secondary" onClick={compare}>Check latest note</Button>
        </div>
      )}
    </div>
  );
}

export function SaveIdea({ card, book, version }: { card: Pick<LearningCard, 'id' | 'title' | 'note'>; book: Notebook; version: string }) {
  const { scope } = useCourse();
  const { addReflection, ready } = useLearning();
  const [status, setStatus] = useState('');
  if (scope) return book.data ? <NoteEditor itemId={card.id} title={card.title} book={book} contentVersion={version} /> : <ReadStatus {...book} />;
  const saved = status === 'Saved in this browser.';
  return <div>
    {!saved && <Button variant="ghost" disabled={!ready} onClick={() => setStatus(addReflection(`${card.title}: ${card.note}`) || 'Saved in this browser.')}>Save this idea</Button>}
    <p role="status" className="text-caption font-bold">{status || (ready ? 'Saves this idea in this browser only.' : 'Notebook unavailable until we can check your sign-in.')}</p>
    {saved && <Link to="/your-space" className={courseLink}>Open notebook</Link>}
  </div>;
}

export function Story({ card, book, version }: { card: LearningCard; book: Notebook; version: string }) {
  const { scope } = useCourse();
  const editor = (item: { id: string; title: string }) => scope && book.data && (
    <NoteEditor key={item.id} itemId={item.id} title={item.title} book={book} contentVersion={version} />
  );
  return (
    <article className="card min-w-0 p-6">
      {card.historicalDate && <time className="num mb-2 block text-caption font-bold text-ink-muted" dateTime={card.historicalDate}>{card.historicalDate}</time>}
      <h2 className="text-title">{card.title}</h2>
      <p className="mt-2 text-body text-ink-soft">{card.story}</p>
      {card.table && <table className="mt-4 w-full table-fixed text-left text-caption [overflow-wrap:anywhere]">
        <caption className="sr-only">{card.title}</caption>
        <thead><tr>{card.table.headings.map(h => <th key={h} scope="col" className="py-2 text-right first:text-left">{h}</th>)}</tr></thead>
        <tbody>{card.table.rows.map(([title, a, b]) => <tr key={title} className="border-t-2 border-line"><th className="py-3" scope="row">{title}</th><td className="num text-right">{a}</td><td className="num text-right">{b}</td></tr>)}</tbody>
      </table>}
      <Sources sources={card.sources} />
      <div className="mt-3 border-t-2 border-line pt-4">
        <h3 className="text-body font-extrabold">One thing to remember</h3>
        <p className="mt-1 text-body text-ink-soft">{card.note}</p>
        <SaveIdea card={card} book={book} version={version} />
      </div>
      {card.discoveries.map(item => (
        <details key={item.id} className="mt-3 border-t-2 border-line pt-2">
          <summary className="min-h-11 cursor-pointer py-3 text-body font-extrabold text-learn-text">{item.title}</summary>
          <p className="text-body text-ink-soft">{item.note}</p>
          <Sources sources={item.sources} />
          {editor(item)}
        </details>
      ))}
    </article>
  );
}

export function CourseNotebook() {
  const book = useNotebook();
  const [removed, setRemoved] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Card className="mb-6 min-w-0 p-6 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-title">Your course notes</h2>
        {book.data && <Chip>{book.entries.size} saved</Chip>}
      </div>
      <p className="mt-1 text-caption text-ink-soft">Saved to your account. Only you can read them.</p>
      <p className="mt-2 text-caption font-bold text-brand-text" role="status">{removed}</p>
      {!book.data ? <ReadStatus error={book.error} reload={book.reload} /> : book.rows.size ? (
        <ul>
          {Array.from(book.rows.values()).map(entry => (
            <li key={entry.itemId} className="mt-4 border-t-2 border-line pt-4">
              <h3 className="text-title">{entry.title}</h3>
              <p className="mt-2 text-body text-ink-soft">{entry.authoredNote}</p>
              <Sources sources={entry.sources} />
              <NoteEditor itemId={entry.itemId} title={entry.title} book={book} contentVersion={entry.contentVersion}
                onRemoved={title => { setRemoved(`Removed “${title}” from your notebook.`); heading.current?.focus(); }} />
              {book.entries.has(entry.itemId) && <div className="mt-3">
                {entry.missionId === 'portfolio-learning' ? <Link className={courseLink} to="/learn/portfolio">Revisit portfolio lessons</Link> :
                  entry.missionId === 'chart-learning' ? <Link className={courseLink} to="/explore">Explore market charts</Link> :
                  <StartButton secondary input={{ contractVersion: '1', kind: 'practice', cardId: entry.cardId }}>Practise question</StartButton>}
              </div>}
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-body text-ink-soft">Save a story or discovery to keep it here.</p>}
      <Link className={`${courseLink} mt-4`} to={coursePath}>Return to Learn <Icon name="arrow" size={14} /></Link>
    </Card>
  );
}
