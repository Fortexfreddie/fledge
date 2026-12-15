import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { cx } from './ui';

export interface DropdownOption {
  value: string;
  label: string;
}

/**
 * Design-system dropdown (replaces native <select> popups, which ignore
 * tokens). Button + listbox pattern: arrows move, Enter/Space selects,
 * Esc closes and returns focus, outside click closes. Menu height is
 * capped with scroll for long lists (e.g. time zones).
 */
export function Dropdown({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  disabled = false,
  className = ''
}: {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const reactId = useId();
  const triggerId = id ?? reactId;
  const listId = `${triggerId}-listbox`;
  const selected = options.find(option => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const focusOption = (index: number) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    const target = buttons?.[index] ?? buttons?.[0];
    target?.focus();
  };

  const openMenu = (focusSelected: boolean) => {
    if (disabled) return;
    setOpen(true);
    const idx = Math.max(0, options.findIndex(option => option.value === value));
    window.setTimeout(() => focusOption(focusSelected ? idx : 0), 0);
  };

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const choose = (optionValue: string) => {
    onChange(optionValue);
    close();
  };

  const onTriggerKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu(event.key === 'ArrowUp' ? false : true);
    }
  };

  const onMenuKey = (event: React.KeyboardEvent) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(Math.min(buttons.length - 1, current + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(Math.max(0, current - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(buttons.length - 1);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key.length === 1 && event.key !== ' ') {
      const letter = event.key.toLowerCase();
      const start = current + 1;
      const found = [...buttons.slice(start), ...buttons.slice(0, start)].findIndex(b =>
        (b.textContent ?? '').trim().toLowerCase().startsWith(letter)
      );
      if (found >= 0) {
        event.preventDefault();
        focusOption((start + found) % buttons.length);
      }
    } else if (event.key === ' ') {
      event.preventDefault();
      const option = options[current];
      if (option) choose(option.value);
    }
  };

  return (
    <span ref={wrapRef} className={cx('relative block', className)}>
      <button
        ref={buttonRef}
        id={triggerId}
        type="button"
        className="field flex w-full items-center justify-between gap-2 text-left"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close(false) : openMenu(true))}
        onKeyDown={onTriggerKey}
      >
        <span className="min-w-0 truncate">{selected?.label ?? ''}</span>
        <Icon name="caret" size={16} className={cx('shrink-0 text-ink-soft transition-transform duration-press', open && 'rotate-90')} />
      </button>
      {open && (
        <ul
          ref={menuRef}
          id={listId}
          role="listbox"
          aria-labelledby={triggerId}
          className="card absolute left-0 right-0 top-full z-30 mt-2 max-h-64 overflow-y-auto p-2"
          onKeyDown={onMenuKey}
        >
          {options.map(option => {
            const isSelected = option.value === selected?.value;
            return (
              <li key={option.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  className={cx(
                    'flex min-h-11 w-full items-center gap-2 rounded-chip px-3 text-left text-caption font-bold transition-colors duration-press',
                    isSelected ? 'bg-learn-tint text-learn-text' : 'text-ink hover:bg-surface'
                  )}
                  onClick={() => choose(option.value)}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {isSelected && <Icon name="check" size={16} className="shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </span>
  );
}
