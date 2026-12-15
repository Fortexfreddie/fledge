import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { classificationLabel, type CatalogInstrument } from '../lib/market';
import { displayValue, fixed } from '../lib/replay';
import { useMarketCatalog, useMarketData } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { MarketView } from '../components/MarketView';
import { ReflectionForm } from '../components/ReflectionForm';
import { TradeTicket } from '../components/TradeTicket';
import { ResurfaceCard } from '../components/LearningFeatures';
import { ButtonLink, Card, EmptyOrError, Eyebrow, Skeleton } from '../components/ui';
import { NotFound } from './YourSpace';

const decimalString = /^-?\d+(\.\d+)?$/;

/** Plain-language verdict for a replay limit outcome. Raw reason codes
 * (MAX_ALLOCATION, …) are never shown to learners. */
function replayVerdict(reason: string) {
  switch (reason) {
    case 'MAX_ALLOCATION': return 'This goes past the lesson’s limit — one asset can only make up so much of the portfolio.';
    case 'INSUFFICIENT_CASH': return 'The example portfolio didn’t have enough cash for that buy.';
    case 'MAX_BUY': return 'This goes past the lesson’s limit for a single buy.';
    case 'ASSET_ALLOWLIST': return 'This asset isn’t allowed in the lesson.';
    default: return !reason || /^[A-Z][A-Z0-9_]*$/.test(reason)
      ? 'This goes past the lesson’s limit.'
      : `This goes past the lesson’s limit: ${reason.replace(/\.*$/, '')}.`;
  }
}

function replayDate(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Server replay preview (public endpoints, Phase 0 observed 200). RAY only:
 * the API's recorded replay covers one fixed lesson, not arbitrary assets. */
function ReplayPreviewCard() {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error' }
    | { kind: 'ready'; date: string; amount: string; priceUsd: string; unitsBought: string; allowed: boolean; reason: string; afterAllocation: string }
  >({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    queueMicrotask(async () => {
      if (!alive) return;
      try {
        const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
        const lessonRes = await fetch(`${base}/api/v1/replay/lesson`, { signal: AbortSignal.timeout(10000) });
        if (!lessonRes.ok) throw new Error('lesson');
        const lesson = (await lessonRes.json()) as { decisionDate?: string; terms?: { openingBuyUsd?: string } };
        if (!alive) return;
        const date = lesson.decisionDate ?? '2026-12-06';
        const amount = lesson.terms?.openingBuyUsd ?? '20';
        const previewRes = await fetch(`${base}/api/v1/replay/preview?date=${encodeURIComponent(date)}&amountUsd=${encodeURIComponent(amount)}`, {
          signal: AbortSignal.timeout(10000)
        });
        if (!previewRes.ok) throw new Error('preview');
        const preview = (await previewRes.json()) as {
          priceUsd?: string; unitsBought?: string; allowed?: boolean; reason?: string;
          after?: { allocationPercent?: string };
        };
        if (!alive) return;
        setState({
          kind: 'ready',
          date,
          amount,
          priceUsd: preview.priceUsd ?? 'Unavailable',
          unitsBought: preview.unitsBought ?? '—',
          allowed: preview.allowed === true,
          reason: typeof preview.reason === 'string' ? preview.reason : '',
          afterAllocation: preview.after?.allocationPercent ?? '—'
        });
      } catch {
        if (alive) setState({ kind: 'error' });
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Card className="p-5 sm:p-6">
      <Eyebrow>Replay a past decision</Eyebrow>
      <h2 className="mt-1 text-title">What if you had practised this buy?</h2>
      {state.kind === 'loading' && <p className="mt-2 text-caption font-bold text-ink-soft">Loading the recorded replay…</p>}
      {state.kind === 'error' && (
        <p className="mt-2 text-caption font-bold text-ink-soft">
          The recorded replay is unavailable right now. Try again from the Replay Lab.
        </p>
      )}
      {state.kind === 'ready' && (
        <>
          <p className="mt-3 text-body text-ink-soft">
            On <span className="num font-extrabold text-ink">{replayDate(state.date)}</span>, RAY cost{' '}
            <span className="num font-extrabold text-ink">{decimalString.test(state.priceUsd) ? displayValue(state.priceUsd) : state.priceUsd}</span>.
          </p>
          <div className="mt-2 space-y-1.5 text-body text-ink-soft">
            <p>
              A <span className="num font-extrabold text-ink">{decimalString.test(state.amount) ? displayValue(state.amount) : `$${state.amount}`}</span> practice
              buy would have bought about{' '}
              <span className="num font-extrabold text-ink">{decimalString.test(state.unitsBought) ? `${fixed(state.unitsBought, 1)} RAY` : '—'}</span>.
            </p>
            <p>
              That would have made RAY about{' '}
              <span className="num font-extrabold text-ink">{decimalString.test(state.afterAllocation) ? displayValue(state.afterAllocation, false, 1) : '—'}</span>{' '}
              of the example portfolio.
            </p>
          </div>
          <p className="mt-3 text-caption font-bold text-ink-muted">
            {state.allowed ? 'This fits within the lesson’s limit.' : replayVerdict(state.reason)}{' '}
            Recorded past price, not a forecast. Source: GeckoTerminal via the replay service.
          </p>
        </>
      )}
    </Card>
  );
}

function AssetResurface({ instrument }: { instrument: CatalogInstrument }) {
  const { history } = useMarketData(instrument);
  const points = history.data?.history.points ?? [];
  return <ResurfaceCard instrumentId={instrument.id} points={points} />;
}

function TradePanel({ instrument }: { instrument: CatalogInstrument }) {
  return (
    <>
      <TradeTicket instrument={instrument} />
      <div>
        <ButtonLink to="/learn/daily" variant="ghost" size="sm">
          Compare two Solana price moves
          <Icon name="arrow" size={14} />
        </ButtonLink>
      </div>
      {instrument.id === 'raydium' && <ReplayPreviewCard />}
    </>
  );
}

export function AssetDetail() {
  const { assetId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const catalog = useMarketCatalog();
  const [prefill, setPrefill] = useState({ token: 0, text: '' });
  const instrument = catalog.data?.instruments.find(item => item.id === assetId);
  const assetSentRef = useRef(false);
  useEffect(() => {
    if (instrument && !assetSentRef.current) {
      assetSentRef.current = true;
      window.dispatchEvent(new CustomEvent('pip:asset-selected', { detail: { asset: instrument.name } }));
    }
  }, [instrument]);
  if (catalog.status === 'ready' && !instrument) return <NotFound />;

  return (
    <>
      <Link to="/explore" onClick={e => {
        if (state?.fromMarket && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); void navigate(-1); }
      }} className="inline-flex items-center gap-1 text-caption font-extrabold text-brand-text underline underline-offset-2">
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

      {catalog.status === 'error' && !instrument && (
        <div className="mt-6">
          <EmptyOrError
            title="Markets are taking a breather."
            message="We couldn’t load this asset. Try again in a moment."
            retry={catalog.retry}
          />
        </div>
      )}

      {catalog.status === 'loading' && (
        <Card className="mt-6 p-5 sm:p-6" aria-hidden="true">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-4 h-10 w-52" />
          <Skeleton className="mt-6 h-64 w-full" />
        </Card>
      )}

      {instrument && catalog.status === 'error' && <p role="status">Showing the previous catalog. Practice is unavailable until the registry refreshes. <button type="button" className="btn btn-secondary btn-sm" onClick={catalog.retry}>Retry</button></p>}
      {instrument && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <MarketView key={instrument.id} instrument={instrument} onAskWhy={question => setPrefill(current => ({ token: current.token + 1, text: question }))} />
            {instrument.classification !== 'tokenized-equity-exposure' && <AssetResurface instrument={instrument} />}

            <Card className="p-5 sm:p-6">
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

          <div className="min-w-0 space-y-6">
            <TradePanel instrument={instrument} />

            <Card className="p-5 sm:p-6">
              <Eyebrow>Your notebook</Eyebrow>
              <h2 className="mt-1 text-title">What’s your next question?</h2>
              <ReflectionForm className="mt-4" instrumentId={instrument.id} prefillToken={prefill.token} prefillText={prefill.text} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
