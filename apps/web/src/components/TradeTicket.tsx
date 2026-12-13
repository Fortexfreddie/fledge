import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CatalogInstrument } from '../lib/market';
import { formatMarketUsd } from '../lib/market';
import { capabilities } from '../lib/capabilities';
import { estimateUnits, isUsdAmountInput } from '../lib/decimal';
import {
  confirmTrade,
  createRound,
  createTradePreview,
  describeDisabledReasons,
  fetchServerPortfolio,
  mapTradeError,
  newIdempotencyKey,
  reviewSentence,
  type BuyReason,
  type FinancialReceipt,
  type TradeCommandInput,
  type TradePreview
} from '../lib/trading';
import { Icon } from './Icon';
import { useSession } from './SessionProvider';
import { Button, Card, Chip, cx } from './ui';

export function AuthGate({ children }: { children: ReactNode }) {
  const { session, refresh } = useSession();
  if (session.status === 'restoring') {
    return <p className="text-caption font-bold text-ink-soft">Checking your sign-in…</p>;
  }
  if (session.status === 'unavailable') {
    return (
      <div className="rounded-control border-2 border-line bg-surface p-4">
        <p role="alert" className="text-caption font-bold text-ink-soft">{session.message}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => void refresh()}>Try again</Button>
      </div>
    );
  }
  if (session.status === 'expired') {
    return <p role="status" className="text-caption font-bold text-ink-soft">Your session ended. Sign in again to continue.</p>;
  }
  if (session.status !== 'authenticated') {
    return (
      <div className="rounded-control border-2 border-line bg-surface p-4">
        <h3 className="text-title">Sign in to practice trading</h3>
        <p className="mt-1 text-caption font-bold text-ink-soft">
          Practice trading needs an account, so this part is waiting on sign-in. You can still explore prices,
          lessons and your notebook without an account.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

const quickAmounts = ['5', '10', '25'];

export function TradeTicket({
  instrument,
  priceDecimal,
  coverageComplete,
  className = ''
}: {
  instrument: CatalogInstrument;
  priceDecimal: string | null;
  coverageComplete?: boolean;
  className?: string;
}) {
  const { session } = useSession();
  const scope = session.status === 'authenticated' ? session.scope : undefined;
  const activeRoundId = session.status === 'authenticated' ? session.account.activeRoundId : null;
  const canTrade = capabilities.tradingPolicyEnabled && capabilities.canTrade(instrument);
  const [action, setAction] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('10');
  const [reason, setReason] = useState<BuyReason>('learn');
  const [step, setStep] = useState<'ticket' | 'review' | 'result'>('ticket');
  const [preview, setPreview] = useState<TradePreview | null>(null);
  const [receipt, setReceipt] = useState<FinancialReceipt | null>(null);
  const [pending, setPending] = useState(false);
  const [errorText, setErrorText] = useState<{ title: string; message: string } | null>(null);
  const [fieldError, setFieldError] = useState('');
  const [cash, setCash] = useState<string | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const confirmKeyRef = useRef<string | null>(null);
  const roundKeyRef = useRef<string | null>(null);
  const previewedRef = useRef(false);

  const reasons = describeDisabledReasons(instrument.disabledReasons);
  const amountValid = isUsdAmountInput(amount) && Number(amount) > 0;
  const unitsEstimate = canTrade && priceDecimal && amountValid ? estimateUnits(amount, priceDecimal) : null;
  const priceText = priceDecimal ? formatMarketUsd(priceDecimal) : 'Unavailable';

  useEffect(() => {
    if (!canTrade || !scope || !activeRoundId) return;
    let alive = true;
    void fetchServerPortfolio(activeRoundId, scope).then(p => {
      if (alive && !scope.signal.aborted) setCash(p.cash);
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [activeRoundId, canTrade, scope]);

  const fail = (error: unknown) => {
    const mapped = mapTradeError(error);
    setErrorText(mapped);
    window.dispatchEvent(new CustomEvent('pip:trade-error', { detail: mapped }));
  };

  const ensureRound = async (): Promise<string> => {
    if (!scope) throw new Error('Sign-in required.');
    if (activeRoundId) return activeRoundId;
    if (roundId) return roundId;
    roundKeyRef.current ??= newIdempotencyKey();
    const created = await createRound('100', roundKeyRef.current, scope);
    setRoundId(created.roundId);
    setCash(created.cash);
    return created.roundId;
  };

  const toReview = async () => {
    setErrorText(null);
    setFieldError('');
    if (!amountValid) {
      setFieldError('Enter an amount in dollars, like 10 or 10.50.');
      return;
    }
    if (!canTrade || !scope || pending) return;
    setPending(true);
    try {
      const id = await ensureRound();
      const input: TradeCommandInput = { instrumentId: instrument.id, action, amountUsd: amount, reason: action === 'buy' ? reason : undefined };
      const result = await createTradePreview(id, input, scope);
      if (scope.signal.aborted) return;
      setPreview(result);
      confirmKeyRef.current = newIdempotencyKey();
      setStep('review');
      if (!previewedRef.current) {
        previewedRef.current = true;
        window.dispatchEvent(new CustomEvent('pip:trade-preview', { detail: { symbol: instrument.symbol } }));
      }
    } catch (error) {
      if (!scope.signal.aborted) fail(error);
    } finally {
      setPending(false);
    }
  };

  const confirm = async () => {
    if (!preview || !scope || !canTrade || pending) return;
    setPending(true);
    setErrorText(null);
    try {
      confirmKeyRef.current ??= newIdempotencyKey();
      const result = await confirmTrade(preview.previewId, confirmKeyRef.current, scope);
      if (scope.signal.aborted) return;
      setReceipt(result);
      setStep('result');
      setCash(result.resultingCash);
      window.dispatchEvent(new CustomEvent('pip:trade-confirmed', { detail: { action: result.action, instrumentId: result.instrumentId } }));
    } catch (error) {
      if (!scope.signal.aborted) fail(error);
    } finally {
      setPending(false);
    }
  };

  const ticketForm = (disabled: boolean) => (
    <fieldset disabled={disabled} className={disabled ? 'opacity-60' : ''}>
      <div className="flex gap-2" role="group" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map(option => (
          <button
            key={option}
            type="button"
            className={cx('pill min-h-11 flex-1', action === option && 'pill-active')}
            aria-pressed={action === option}
            disabled={disabled}
            onClick={() => setAction(option)}
          >
            {option === 'buy' ? 'Practice buy' : 'Practice sell'}
          </button>
        ))}
      </div>

      <label className="mt-4 block text-caption font-extrabold text-ink-soft" htmlFor={`trade-amount-${instrument.id}`}>
        Amount in practice dollars
      </label>
      <input
        id={`trade-amount-${instrument.id}`}
        className="field mt-1"
        inputMode="decimal"
        value={amount}
        disabled={disabled}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby={fieldError ? `trade-amount-error-${instrument.id}` : undefined}
        onChange={event => setAmount(event.target.value)}
      />
      {fieldError && (
        <p id={`trade-amount-error-${instrument.id}`} className="mt-1 text-caption font-bold text-loss" role="alert">
          {fieldError}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {quickAmounts.map(quick => (
          <button
            key={quick}
            type="button"
            className={cx('pill', amount === quick && 'pill-active')}
            aria-pressed={amount === quick}
            disabled={disabled}
            onClick={() => setAmount(quick)}
          >
            <span className="num">${quick}</span>
          </button>
        ))}
      </div>

      {action === 'buy' && (
        <label className="mt-4 block text-caption font-extrabold text-ink-soft" htmlFor={`trade-reason-${instrument.id}`}>
          Why are you practising this buy?
        </label>
      )}
      {action === 'buy' && (
        <select
          id={`trade-reason-${instrument.id}`}
          className="field mt-1"
          value={reason}
          disabled={disabled}
          onChange={event => setReason(event.target.value as BuyReason)}
        >
          <option value="learn">I want to learn how it works</option>
          <option value="understand-business">I want to understand the business</option>
          <option value="diversify">I am spreading practice money out</option>
          <option value="other">Another reason</option>
        </select>
      )}

      <p className="mt-3 text-caption font-bold text-ink-soft">
        Latest price <span className="num">{priceText}</span>
        {unitsEstimate && !disabled ? ` · about ${unitsEstimate} ${instrument.symbol} (estimate)` : ''}
      </p>
      <p className="num mt-1 text-caption text-ink-muted">
        {cash !== null ? `Practice cash available: $${cash}` : 'Practice cash will show here once you are signed in.'}
      </p>

      <Button type="button" className="mt-4 w-full" disabled={disabled || pending} onClick={() => void toReview()}>
        {pending ? 'Checking…' : 'Review practice trade'}
      </Button>
    </fieldset>
  );

  return (
    <div id="tour-trade">
    <Card className={`p-6 ${className}`}>
      <div className="flex items-start gap-2">
        <Icon name="lock" size={20} className="mt-0.5 shrink-0 text-learn-text" />
        <div>
          <h2 className="text-title">Practice {instrument.symbol}</h2>
          <p className="mt-1 text-caption font-bold text-ink-soft">
            Practice money only. Nothing here uses real money.
          </p>
        </div>
        <span className="ml-auto">
          <Chip tone="neutral">Practice</Chip>
        </span>
      </div>

      {errorText && (
        <div className="mt-4" role="alert">
          <p className="text-caption font-extrabold text-ink">{errorText.title}</p>
          <p className="mt-1 text-caption font-bold text-ink-soft">{errorText.message}</p>
        </div>
      )}

      {!canTrade ? (
        <>
          <div className="mt-4 space-y-2" aria-label="Why practice trading is unavailable">
            {reasons.map(reasonText => (
              <p key={reasonText} className="text-caption font-bold text-ink-soft">
                {reasonText}
              </p>
            ))}
          </div>
          <div className="mt-4">{ticketForm(true)}</div>
          <details className="mt-4 rounded-control border-2 border-line bg-surface px-4 py-3">
            <summary className="inline-flex min-h-9 cursor-pointer items-center text-caption font-extrabold text-ink-soft">
              How this price works
            </summary>
            <p className="mt-2 text-caption text-ink-soft">
              Source details show as “{instrument.validationStatus}”.{' '}
              {coverageComplete
                ? 'The price history we received covers the full range shown.'
                : 'The price history may have gaps — empty stretches are shown as breaks, never filled in.'}{' '}
              A price can be looked at for learning even when trading checks are not finished.
            </p>
          </details>
        </>
      ) : (
        <AuthGate>
          {step === 'ticket' && <div className="mt-4">{ticketForm(false)}</div>}
          {step === 'review' && preview && (
            <div className="mt-4">
              <p className="rounded-control border-2 border-line bg-surface px-4 py-3 text-caption font-bold text-ink">
                {reviewSentence(
                  { instrumentId: instrument.id, action: preview.action, amountUsd: preview.amountUsd },
                  instrument.name,
                  preview.acceptedPrice ? formatMarketUsd(preview.acceptedPrice) : priceText,
                  preview.units ?? unitsEstimate,
                  instrument.symbol
                )}
              </p>
              {preview.units && preview.acceptedPrice && (
                <p className="num mt-2 text-caption text-ink-muted">
                  Server preview: {preview.units} {instrument.symbol} at {formatMarketUsd(preview.acceptedPrice)}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" className="flex-1" disabled={pending} onClick={() => void confirm()}>
                  {pending ? 'Confirming…' : 'Confirm practice trade'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  disabled={pending}
                  onClick={() => {
                    setStep('ticket');
                    setPreview(null);
                  }}
                >
                  Go back
                </Button>
              </div>
            </div>
          )}
          {step === 'result' && receipt && (
            <div className="mt-4">
              <p className="text-title">Practice {receipt.action === 'buy' ? 'buy' : 'sell'} done.</p>
              <dl className="num mt-3 space-y-1 text-caption font-bold text-ink-soft">
                <div className="flex justify-between"><dt>Amount</dt><dd>${receipt.amountUsd}</dd></div>
                <div className="flex justify-between"><dt>Units</dt><dd>{receipt.units} {instrument.symbol}</dd></div>
                <div className="flex justify-between"><dt>Price used</dt><dd>{formatMarketUsd(receipt.acceptedPrice)}</dd></div>
                <div className="flex justify-between"><dt>Practice cash left</dt><dd>${receipt.resultingCash}</dd></div>
              </dl>
              <p className="mt-2 text-caption text-ink-muted">Figures above are from the practice service. Average cost lives in your portfolio.</p>
              <Button
                type="button"
                variant="secondary"
                className="mt-4 w-full"
                onClick={() => {
                  setStep('ticket');
                  setReceipt(null);
                  setPreview(null);
                }}
              >
                Make another practice trade
              </Button>
            </div>
          )}
        </AuthGate>
      )}
    </Card>
    </div>
  );
}

/** Right-side drawer version of the ticket, used from Market watch rows. */
export function TradeDrawer({
  instrument,
  priceDecimal,
  onClose
}: {
  instrument: CatalogInstrument;
  priceDecimal: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Practice trading ${instrument.name}`}>
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close practice trading panel" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto p-4">
        <div className="mb-2 flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} autoFocus>
            <Icon name="close" size={16} />
            Close
          </Button>
        </div>
        <TradeTicket instrument={instrument} priceDecimal={priceDecimal} />
      </div>
    </div>,
    document.body
  );
}
