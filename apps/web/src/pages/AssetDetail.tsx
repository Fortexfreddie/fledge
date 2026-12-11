import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { classificationLabel } from '../lib/market';
import { useMarketCatalog } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { MarketView } from '../components/MarketView';
import { ReflectionForm } from '../components/ReflectionForm';
import { Button, ButtonLink, Card, EmptyOrError, Eyebrow, Skeleton } from '../components/ui';
import { NotFound } from './YourSpace';

export function AssetDetail() {
  const { assetId } = useParams();
  const catalog = useMarketCatalog();
  const [prefill, setPrefill] = useState({ token: 0, text: '' });
  const instrument = catalog.data?.instruments.find(item => item.id === assetId);
  if (catalog.status === 'ready' && !instrument) return <NotFound />;

  return (
    <>
      <Link to="/explore" className="inline-flex items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2">
        <Icon name="back" size={14} />
        All markets
      </Link>

      <header className="mt-4">
        <Eyebrow>Asset explorer</Eyebrow>
        <h1 className="mt-2 text-heading">{instrument?.name ?? 'Asset details'}</h1>
        <p className="mt-2 text-body text-ink-soft">
          {instrument ? classificationLabel(instrument.classification) : 'Loading the instrument registry.'}
        </p>
      </header>

      {catalog.status === 'error' && (
        <div className="mt-6">
          <EmptyOrError
            title="Markets are taking a breather."
            message="We couldn’t load this asset. Try again in a moment."
            retry={catalog.retry}
          />
        </div>
      )}

      {catalog.status === 'loading' && (
        <Card className="mt-6 p-6" aria-hidden="true">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-4 h-10 w-52" />
          <Skeleton className="mt-6 h-64 w-full" />
        </Card>
      )}

      {instrument && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <MarketView instrument={instrument} onAskWhy={question => setPrefill(current => ({ token: current.token + 1, text: question }))} />

            <Card className="p-6">
              <div className="flex items-start gap-3">
                <Icon name="info" size={22} className="mt-0.5 text-learn-text" />
                <div>
                  <h2 className="text-title">What this asset represents</h2>
                  <p className="mt-2 text-body text-ink-soft">{instrument.caveat}</p>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div>
                      <dt className="text-caption font-bold text-ink-soft">Symbol</dt>
                      <dd className="num text-caption font-extrabold">{instrument.symbol}</dd>
                    </div>
                    <div>
                      <dt className="text-caption font-bold text-ink-soft">Network</dt>
                      <dd className="text-caption font-extrabold">{instrument.network ?? 'Coin-wide reference'}</dd>
                    </div>
                    <div>
                      <dt className="text-caption font-bold text-ink-soft">Unit basis</dt>
                      <dd className="text-caption font-extrabold">{instrument.unitBasis}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="p-6">
              <Icon name="lock" size={22} className="text-learn-text" />
              <h2 className="mt-2 text-title">Room to understand first.</h2>
              <p className="mt-2 text-caption font-bold text-ink-soft">
                Practice trading is currently unavailable for this asset. You can still explore the data and build your
                understanding.
              </p>
              <Button variant="secondary" className="mt-4 w-full" disabled aria-describedby="trading-availability">
                Practice trading unavailable
              </Button>
              <p id="trading-availability" className="mt-2 text-caption text-ink-muted">
                Source coverage, units, freshness, and numeric policies require review before trading can begin.
              </p>
              <ButtonLink to="/learn/price-and-risk" variant="ghost" size="sm" className="mt-3">
                Understand prices and risk
                <Icon name="arrow" size={14} />
              </ButtonLink>
            </Card>

            <Card className="p-6">
              <Eyebrow>Your notebook</Eyebrow>
              <h2 className="mt-1 text-title">What’s your next question?</h2>
              <ReflectionForm className="mt-4" prefillToken={prefill.token} prefillText={prefill.text} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
