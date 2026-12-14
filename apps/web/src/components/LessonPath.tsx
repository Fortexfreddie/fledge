import { cx } from './ui';
import { Icon } from './Icon';

export interface PathStep {
  id: string;
  title: string;
  state: 'done' | 'current' | 'locked';
}

/** Duolingo-style nodes: done, current, locked. Decorative connectors. */
export function LessonPath({ steps }: { steps: PathStep[] }) {
  return (
    <div className="flex items-center gap-[4px] [container-type:inline-size] min-[432px]:gap-[8px]">
      {steps.map((step, index) => (
        <div key={step.id} className="flex flex-1 items-center gap-[4px] last:flex-none min-[432px]:gap-[8px]">
          <span
            className={cx(
              'grid size-[min(40px,15cqw)] shrink-0 place-items-center rounded-full border-2 min-[360px]:size-[min(48px,15cqw)] min-[432px]:size-[min(56px,15cqw)]',
              step.state === 'done' && 'border-brand bg-brand text-brand-ink',
              step.state === 'current' && 'border-learn bg-learn text-learn-ink',
              step.state === 'locked' && 'border-line bg-surface text-ink-muted'
            )}
            title={step.title}
          >
            {step.state === 'done' ? (
              <Icon name="check" size={22} />
            ) : step.state === 'current' ? (
              <Icon name="learn" size={22} />
            ) : (
              <Icon name="lock" size={18} />
            )}
            <span className="sr-only">
              {step.title}: {step.state === 'done' ? 'completed' : step.state === 'current' ? 'current lesson' : 'not started'}
            </span>
          </span>
          {index < steps.length - 1 && <span className="h-1 flex-1 rounded-full bg-line" aria-hidden="true" />}
        </div>
      ))}
    </div>
  );
}
