import { Icon } from './Icon';
import { AllocationBar, ButtonLink, Card, Chip, Coin } from './ui';
import { assets } from '../lib/content';
import { formatUsd } from '../lib/model';
import { practiceAssetTotal, practiceCash, practiceHoldings, practiceTotal } from '../lib/progress';

export function PracticePortfolio({ className = '', showLink = true }: { className?: string; showLink?: boolean }) {
  return (
    <Card className={`p-6 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-title">Practice portfolio</h2>
        <Chip tone="neutral">Example</Chip>
      </div>
      <p className="num mt-2 text-num-xl">{formatUsd(practiceTotal)}</p>
      <p className="text-caption font-bold text-ink-soft">virtual USD</p>

      <div className="mt-4">
        <AllocationBar
          label={`${formatUsd(practiceCash)} available cash and ${formatUsd(practiceAssetTotal)} in assets`}
          segments={[
            { key: 'cash', label: 'Available cash', value: Number(practiceCash), className: 'bg-learn' },
            { key: 'assets', label: 'In assets', value: Number(practiceAssetTotal), className: 'bg-brand' }
          ]}
        />
      </div>

      <dl className="mt-3 flex flex-wrap justify-between gap-3">
        <div>
          <dt className="flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <span className="size-2 rounded-full bg-learn" aria-hidden="true" />
            Available cash
          </dt>
          <dd className="num mt-0.5 text-num-md">{formatUsd(practiceCash)}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
            In assets
          </dt>
          <dd className="num mt-0.5 text-num-md">{formatUsd(practiceAssetTotal)}</dd>
        </div>
      </dl>

      <ul className="mt-4 border-t-2 border-line">
        {practiceHoldings.map(holding => {
          const asset = assets.find(item => item.id === holding.instrumentId);
          if (!asset) return null;
          return (
            <li key={holding.instrumentId} className="flex items-center gap-3 border-b-2 border-line py-3">
              <Coin symbol={asset.symbol} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-caption font-extrabold leading-tight">{asset.name}</p>
                <p className="text-caption text-ink-soft">{holding.percentOfAssets}% of assets</p>
              </div>
              <p className="num text-caption font-extrabold">{formatUsd(holding.value)}</p>
            </li>
          );
        })}
      </ul>

      {showLink && (
        <ButtonLink to="/portfolio" variant="secondary" className="mt-4 w-full">
          Understand the example
          <Icon name="arrow" size={16} />
        </ButtonLink>
      )}
      <p className="mt-3 flex items-center gap-1 text-caption text-ink-muted">
        <Icon name="lock" size={14} />
        Fictional holdings · trading unavailable
      </p>
    </Card>
  );
}
