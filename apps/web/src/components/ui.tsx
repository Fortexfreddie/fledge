import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import { formatPercent } from '../lib/marketView';
import { glossaryKeyForLabel } from '../lib/glossary';
import { GlossaryButton } from './Glossary';
import { Icon } from './Icon';
import { Pip } from './Pip';

export function cx(...values: (string | false | null | undefined)[]) {
  return values.filter(Boolean).join(' ');
}

const variants = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  learn: 'btn-learn',
  reward: 'btn-reward',
  ghost: 'btn-ghost',
  danger: 'btn-secondary text-loss border-loss'
} as const;

const sizes = { sm: 'btn-sm', md: '', lg: 'btn-lg' } as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') {
  return cx('btn', variants[variant], sizes[size], extra);
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

export function ButtonLink({
  to,
  variant = 'primary',
  size = 'md',
  className = '',
  children
}: {
  to: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link to={to} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Eyebrow({ children, className = '', tone = 'ink' }: { children: ReactNode; className?: string; tone?: 'ink' | 'learn' }) {
  return <p className={cx('eyebrow', tone === 'learn' && 'text-learn-text', className)}>{children}</p>;
}

export function Card({
  children,
  className = '',
  tone = 'default'
}: {
  children: ReactNode;
  className?: string;
  tone?: 'default' | 'learn';
}) {
  return <section className={cx('card', tone === 'learn' && 'card-learn', className)}>{children}</section>;
}

export function SectionHeading({ title, id, action, className = '' }: { title: string; id?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-3', className)}>
      <h2 id={id} tabIndex={-1} className="text-title">
        {title}
      </h2>
      {action}
    </div>
  );
}

export type ChipTone = 'gain' | 'loss' | 'neutral' | 'learn' | 'reward';

/**
 * A change chip always carries an arrow, a sign and a colour, so the meaning
 * never depends on hue alone. Pass `change` as a percentage.
 */
export function Chip({
  change,
  tone = 'neutral',
  children,
  className = ''
}: {
  change?: number | null;
  tone?: ChipTone;
  children?: ReactNode;
  className?: string;
}) {
  if (change !== undefined) {
    if (change === null || !Number.isFinite(change)) {
      return <span className={cx('chip chip-neutral text-ink-soft', className)}>Unavailable</span>;
    }
    const rounded = change;
    const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
    const visual = direction === 'up' ? '+' : direction === 'down' ? '−' : '=';
    const spoken = direction === 'up' ? 'Up' : direction === 'down' ? 'Down' : 'No change';
    return (
      <span className={cx('chip', direction === 'up' ? 'chip-gain' : direction === 'down' ? 'chip-loss' : 'chip-neutral', className)}>
        <span className="sr-only">
          {spoken} {formatPercent(rounded)}
        </span>
        <span aria-hidden="true">
          {visual} {formatPercent(rounded)}
        </span>
      </span>
    );
  }
  return <span className={cx('chip', `chip-${tone}`, className)}>{children}</span>;
}

export function RangePill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={cx('pill', active && 'pill-active')} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

const coinTints = [
  { symbols: ['BTC', 'ORCA', 'HNT', 'DOGE', 'AMZNX'], background: '#FFE2B8', color: '#7A3E00' },
  { symbols: ['ETH', 'LINK', 'DBR', 'MET', 'AUDIO'], background: '#DCE3FF', color: '#2F3F9E' },
  { symbols: ['SOL', 'PYTH', 'W', 'MPLX', 'POLIS'], background: '#EBDDFF', color: '#5B2AA3' },
  { symbols: ['TSLAX', 'RENDER', 'ATLAS'], background: '#FFDDD6', color: '#8C2E14' },
  { symbols: ['NVDAX', 'JTO', 'KMNO', 'GRASS', 'PUMP'], background: '#D8EFD9', color: '#1F5A28' },
  { symbols: ['AAPLX', 'IO', 'TNSR', 'PRCL'], background: '#E3E6EA', color: '#333A45' },
  { symbols: ['JUP', 'MNDE', 'ACS'], background: '#E9F0D5', color: '#455C0F' },
  { symbols: ['RAY', 'ME', 'NOS'], background: '#FFD9EC', color: '#8A2157' }
];

/** A coin badge shows the ticker on a tint. No brand logos. */
export function Coin({ symbol, size = 'md', className = '' }: { symbol: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const tint = coinTints.find(group => group.symbols.includes(symbol.toUpperCase())) ?? { background: '#EEF0E8', color: '#44503E' };
  return (
    <span
      className={cx('coin', size === 'lg' && 'coin-lg', size === 'sm' && 'coin-sm', className)}
      style={{ backgroundColor: tint.background, color: tint.color, minWidth: symbol.length > 4 ? `${symbol.length + 1}ch` : undefined }}
      aria-hidden="true"
    >
      {symbol.toUpperCase()}
    </span>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  const termKey = glossaryKeyForLabel[label];
  return (
    <div className="rounded-control border-2 border-line bg-surface px-4 py-3">
      <p className="flex items-center gap-1 text-eyebrow text-ink-soft">
        {label}
        {termKey ? (
          <GlossaryButton termKey={termKey} term={label.toLowerCase()} />
        ) : (
          <Icon name="help" size={14} className="text-learn-text" />
        )}
      </p>
      <p className="num mt-1 text-num-md [overflow-wrap:anywhere]">{value}</p>
      <p className="mt-1 text-caption font-bold text-ink-muted">{hint}</p>
    </div>
  );
}

export interface AllocationSegment {
  key: string;
  label: string;
  value: number;
  className: string;
}

/** Cash and holdings as one bar, with a white divider between segments. */
export function AllocationBar({ segments, label }: { segments: AllocationSegment[]; label: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  return (
    <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface" role="img" aria-label={label}>
      {segments.map((segment, index) => (
        <span
          key={segment.key}
          className={cx('h-full', segment.className, index > 0 && 'border-l-[3px] border-white')}
          style={{ width: `${Math.max(0, (segment.value / total) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function Callout({ children, onClick, className = '' }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" className={cx('callout', className)} onClick={onClick}>
      <Icon name="help" size={16} />
      {children}
    </button>
  );
}

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = window.setTimeout(() => done.current(), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  return (
    <div
      role="status"
      className="fixed bottom-6 right-4 z-50 flex w-72 items-start gap-3 rounded-control bg-ink px-4 py-4 text-white shadow-lip-ink sm:right-8"
    >
      <Icon name="check" size={20} className="shrink-0 text-brand" />
      <p className="text-caption font-extrabold text-white">{message}</p>
      <button
        type="button"
        className="-m-2 ml-auto shrink-0 rounded-chip p-2 text-white/80 hover:text-white"
        aria-label="Dismiss"
        onClick={() => done.current()}
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

export function EmptyOrError({
  title,
  message,
  retry,
  action
}: {
  title: string;
  message: string;
  retry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-4 rounded-control border-2 border-line bg-surface p-5">
      <Pip size={64} className="shrink-0" />
      <div className="min-w-[min(100%,10rem)] flex-1 [overflow-wrap:anywhere]">
        <h3 className="text-title">{title}</h3>
        <p className="mt-1 max-w-prose text-caption font-bold text-ink-soft">{message}</p>
      </div>
      {retry && (
        <Button variant="secondary" size="sm" onClick={retry}>
          <Icon name="refresh" size={16} />
          Try again
        </Button>
      )}
      {action}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={cx('skeleton block', className)} aria-hidden="true" />;
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}
