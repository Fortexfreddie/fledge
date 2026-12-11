import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { glossaryByKey } from '../lib/glossary';
import { Icon } from './Icon';

/**
 * A real "?" button (44px hit area) that opens a small definition popover.
 * Esc/outside-click close it and focus returns to the button. Emits a
 * `pip:help-term` window event for the Pip provider (Phase 4); it works
 * with Pip muted because it does not depend on Pip state.
 */
export function GlossaryButton({ termKey, term }: { termKey: string; term: string }) {
  const entry = glossaryByKey.get(termKey);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  if (!entry) return null;

  const toggle = () => {
    setOpen(current => {
      const next = !current;
      if (next) window.dispatchEvent(new CustomEvent('pip:help-term', { detail: { key: termKey, term } }));
      return next;
    });
  };

  return (
    <span ref={wrapRef} className="relative inline-flex">
      <button
        ref={buttonRef}
        type="button"
        className="-m-2 grid size-11 place-items-center rounded-full text-learn-text"
        aria-label={`What is ${term}?`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={panelId}
        onClick={toggle}
      >
        <Icon name="help" size={16} />
      </button>
      {open && (
        <span
          id={panelId}
          role="dialog"
          aria-label={entry.term}
          className="card absolute left-0 top-full z-30 mt-1 block w-64 p-4 text-left"
        >
          <span className="flex items-start justify-between gap-2">
            <strong className="text-body font-extrabold text-ink">{entry.term}</strong>
            <button
              type="button"
              className="-m-2 grid size-11 shrink-0 place-items-center rounded-chip text-ink-soft"
              aria-label={`Close definition of ${entry.term}`}
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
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
              onClick={() => setOpen(false)}
            >
              Learn more in the lesson
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
