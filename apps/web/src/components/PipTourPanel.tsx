import { Icon } from './Icon';

/** Tour bubble body (code-split; loaded when the tour starts). */
export function PipTourPanel({
  text,
  onNext,
  onSkip
}: {
  text: string;
  onNext: () => void;
  onSkip: () => void;
}) {
  return (
    <>
      <div className="flex items-start gap-2">
        <p className="flex-1 text-caption font-bold text-ink">{text}</p>
        <button
          type="button"
          className="-m-2 grid size-11 shrink-0 place-items-center rounded-chip text-ink-soft"
          aria-label="Skip tour"
          onClick={onSkip}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onNext}>
          Next
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onSkip}>
          Skip tour
        </button>
      </div>
    </>
  );
}
