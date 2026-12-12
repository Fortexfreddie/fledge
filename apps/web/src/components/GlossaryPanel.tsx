import type { RefObject } from 'react';
import { Link } from 'react-router';
import type { GlossaryEntry } from '../lib/glossary';
import { Icon } from './Icon';

/** Popover body for GlossaryButton (code-split; loaded on first open). */
export function GlossaryPanel({
  entry,
  panelId,
  onClose
}: {
  entry: GlossaryEntry;
  panelId: string;
  onClose: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <span id={panelId} role="dialog" aria-label={entry.term} className="card absolute left-0 top-full z-30 mt-1 block w-64 p-4 text-left">
      <span className="flex items-start justify-between gap-2">
        <strong className="text-body font-extrabold text-ink">{entry.term}</strong>
        <button
          type="button"
          className="-m-2 grid size-11 shrink-0 place-items-center rounded-chip text-ink-soft"
          aria-label={`Close definition of ${entry.term}`}
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      </span>
      <span className="mt-1 block text-caption font-bold text-ink-soft">{entry.oneLiner}</span>
      {entry.more && <span className="mt-1 block text-caption text-ink-soft">{entry.more}</span>}
      {entry.lessonId && (
        <Link
          to={`/learn/${entry.lessonId}`}
          className="mt-2 inline-flex min-h-9 items-center text-caption font-extrabold text-brand-text underline underline-offset-2"
          onClick={onClose}
        >
          Learn more in the lesson
        </Link>
      )}
    </span>
  );
}
