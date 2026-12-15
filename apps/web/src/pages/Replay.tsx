import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { BackLink, CourseHeading, courseLink } from '../components/CourseControls';
import { AmountField, Comparison, Decision, ReplayStatus, labelClass, summaryClass, useReplayRead } from '../components/ReplayControls';
import { Credit, DateChoices, HistoryInfo, PoolInfo } from '../components/ReplayHistory';
import { Button, ButtonLink, Card, Coin, RangePill, SectionHeading } from '../components/ui';
import {
  displayValue, getLabCatalog, getObservations, getRecordedLesson, labPreview, recordedPreview, replayAmount, replayContext, replayLimit, replayReturn, replayScenarioSchema,
  type RecordedLesson, type ReplayDays, type ReplayHistory, type ReplayInstrument
} from '../lib/replay';
import { formatMarketUsd } from '../lib/market';
import { readablePrice } from '../lib/marketNumbers';

const defaults = { startingCashUsd: '100', openingBuyUsd: '20', limitPercent: '25' };
const card = 'min-w-0 p-5 sm:p-6';
const grid = 'mt-6 grid items-start gap-6 lg:grid-cols-3';

function ModelNotes({ residual }: { residual?: string }) {
  return <p className="mt-4 text-caption font-bold text-ink-soft [overflow-wrap:anywhere]">
    This preview uses observed prices, with no fees or slippage. Fractional units round down to 12 places. A tiny difference can remain in the cost, not in spendable cash.
    {residual && residual !== '0' && <span className="num"> Opening difference: ${residual}.</span>}
  </p>;
}

function GuidedScenario({ lesson }: { lesson: RecordedLesson }) {
  const { terms, source, observations: [first, second], marketData } = lesson;
  const [later, setLater] = useState(false);
  const [amount, setAmount] = useState(lesson.suggestedBuyUsd);
  const [kept, setKept] = useState(false);
  const point = later ? second : first;
  const load = useCallback((signal: AbortSignal) => recordedPreview(lesson, point.date, amount, signal), [lesson, point, amount]);
  const valid = replayAmount.safeParse(amount).success;
  const preview = useReplayRead(valid ? load : null, 300);
  const result = preview.data;
  function switchDay() { setKept(false); setLater(!later); }
  return <div className={grid}>
    <Card className={`${card} lg:col-span-2`}>
      <h2 className="text-title">Historical RAY/USDC replay</h2>
      <p className="mt-2 text-body text-ink-soft">You started with {displayValue(terms.startingCashUsd)} in virtual USD. You invested {displayValue(terms.openingBuyUsd)} in RAY at the first close. Could you add {displayValue(lesson.suggestedBuyUsd)} and stay within {terms.limitPercent}%?</p>
      <p className="mt-4 text-caption font-extrabold">{point.date} · Completed UTC close</p>
      <p className="num mt-1 text-body font-bold [overflow-wrap:anywhere]">{readablePrice(point.closeUsd)} per RAY</p>
      <p className="mt-2 text-caption font-bold text-ink-soft">{marketData.delivery === 'recorded' ? `Recorded evidence · verification: ${marketData.verification}` : 'Recorded prices matched by CoinGecko Pro'} · Solana</p>
      <Credit attribution={source.attribution} />
      <div className="mt-2"><Button onClick={switchDay}>{later ? 'Back to' : 'Compare with'} {later ? first.date : second.date}</Button></div>
      {later ? <Comparison initial={first.portfolio} before={second.portfolio} first={first.date} second={second.date} symbol={source.symbol}>
        Your cash stayed the same. The higher price made RAY a larger share of the total, leaving less room for another purchase.
      </Comparison> : <p className="mt-4 text-body text-ink-soft">You have {displayValue(first.portfolio.cashUsd)} left and <span className="num break-all">{first.portfolio.units} RAY</span>. That’s {displayValue(first.portfolio.allocationPercent, false)} of your portfolio in one asset.</p>}
      <details className="mt-3 text-caption text-ink-soft">
        <summary className={summaryClass}>Prices, source and rounding</summary>
        {lesson.observations.map(o => <p key={o.date} className="num mb-2 [overflow-wrap:anywhere]">{o.date}: {formatMarketUsd(o.closeUsd)} per RAY · ends {o.periodEnd} (exclusive)</p>)}
        <p>{source.provider} · retrieved {source.retrievedOn}. Exact last trade times are unknown. {marketData.checkedAt && `Checked ${marketData.checkedAt}.`}</p>
        <PoolInfo source={source} />
        <a className={courseLink} href={source.evidenceUrl} target="_blank" rel="noopener noreferrer">View pool evidence</a>
        <ModelNotes />
      </details>
    </Card>
    <Decision symbol={source.symbol} date={point.date} limit={terms.limitPercent} amount={amount} setAmount={setAmount} kept={kept} setKept={setKept}
      reset={() => { setKept(false); setLater(false); setAmount(lesson.suggestedBuyUsd); }}
      preview={result && { ...result, purchase: result }} status={valid && <ReplayStatus {...preview} loading="Checking the amount…" />} />
  </div>;
}

function Guided() {
  const lesson = useReplayRead(getRecordedLesson);
  return lesson.data ? <GuidedScenario lesson={lesson.data} /> : <ReplayStatus {...lesson} loading="Opening the recorded lesson…" />;
}

function Scenario({ history, reload }: { history: ReplayHistory; reload: () => void }) {
  const { instrument, observations } = history;
  const [terms, setTerms] = useState(defaults);
  const [amount, setAmount] = useState('5.00');
  const [kept, setKept] = useState(false);
  const [openingId, setOpening] = useState(observations[0]!.id);
  const [comparisonId, setComparison] = useState(observations[1]!.id);
  const first = observations.find(o => o.id === openingId)!;
  const second = observations.find(o => o.id === comparisonId)!;
  function dates(a: string, b: string) { setKept(false); setOpening(a); setComparison(b); }
  function reset() {
    dates(observations[0]!.id, observations[1]!.id);
    setTerms(defaults); setAmount('5.00');
  }
  const invalidAmount = !replayAmount.safeParse(amount).success;
  const scenario = useMemo(() => replayScenarioSchema.safeParse({
    contractVersion: '1', instrumentId: instrument.id, days: history.coverage.days, openingId, comparisonId, ...terms,
    ...(!invalidAmount ? { amountUsd: amount } : {})
  }).data, [instrument.id, history.coverage.days, openingId, comparisonId, terms, amount, invalidAmount]);
  const load = useCallback((signal: AbortSignal) => labPreview(history, scenario!, signal), [history, scenario]);
  const request = useReplayRead(scenario ? load : null, 300);
  // Typing another amount does not invalidate the historical comparison.
  // Never carry a previous decision or a different set of terms forward.
  const previous = request.previous?.scenario;
  const result = request.data ?? (!request.error && scenario && previous?.openingId === openingId && previous.comparisonId === comparisonId
    && previous.startingCashUsd === terms.startingCashUsd && previous.openingBuyUsd === terms.openingBuyUsd
    && previous.limitPercent === terms.limitPercent ? request.previous : undefined);
  const status = scenario ? <ReplayStatus {...request} reload={request.changed ? reload : request.reload} loading="Comparing your choices…" /> :
    <p className="mt-3 text-caption font-bold" role="alert">Use $0.01 to $1,000,000 in whole cents. Invest no more than your balance. Set a whole limit from 1 to 100%.</p>;
  return <div className={grid}>
    <Card className={`${card} lg:col-span-2`}>
      <SectionHeading title="What if you held on?" action={<Coin symbol={instrument.symbol} />} />
      <p className="mt-2 text-body text-ink-soft">{scenario ? `Start with ${displayValue(terms.startingCashUsd)} in virtual USD. Put ${displayValue(terms.openingBuyUsd)} into ${instrument.symbol} and keep the rest in cash.` : 'Check your starting amounts below.'}</p>
      <p className="mt-2 text-caption font-bold text-ink-soft">The first date sets how many units you get. Move forward to see what those same units were worth. What would change if you kept all the cash?</p>
      <a className={courseLink} href="#replay-decision">Jump to the decision</a>
      <details className="mt-1">
        <summary className={summaryClass}>Change balance, investment or limit</summary>
        <div className="mt-1 grid gap-3 sm:grid-cols-3">
          {([['startingCashUsd', 'Balance (virtual USD)'], ['openingBuyUsd', 'Investment (virtual USD)'], ['limitPercent', 'Allocation limit (%)']] as const).map(([key, label]) =>
            <AmountField key={key} label={label} value={terms[key]} percent={key === 'limitPercent'}
              invalid={!(key === 'limitPercent' ? replayLimit : replayAmount).safeParse(terms[key]).success || (key === 'openingBuyUsd' && !scenario)}
              set={v => { setKept(false); setTerms({ ...terms, [key]: v }); }} />)}
        </div>
        <p className="mt-2 text-caption text-ink-soft">The balance is your starting cash. Invest part or all of it. The limit applies only to later purchases: for example, 25% allows one quarter of the current total in this asset. It never forces a sale.</p>
      </details>
      {!scenario && status}
      <DateChoices history={history} first={first} second={second} change={dates} />
      {result && <>
        <Comparison first={first.date} second={second.date} initial={result.initial} before={result.before} symbol={instrument.symbol}>
          {result.priceChangePercent === '0' ? 'The price stayed the same. So did your portfolio value.' : <>
            The price changed by <strong>{displayValue(result.priceChangePercent, false)}</strong>. Your portfolio changed by <strong>{displayValue(result.portfolioChangeUsd)}</strong>.
            {result.before.cashUsd !== '0' && ' Only the invested part moved with the price.'}
          </>}
        </Comparison>
        <p className="mt-3 text-body"><strong>Two separate choices:</strong> keeping all cash would leave {displayValue(terms.startingCashUsd)}. Investing {displayValue(terms.openingBuyUsd)} left a total of {displayValue(result.before.portfolioValueUsd)} before any new purchase.</p>
        <details className="mt-2"><summary className={summaryClass}>How fractional units work</summary>
          <p className="text-caption text-ink-soft">Divide the investment by the opening price to get units. Multiply those units by the later price to value the holding. Add cash for the total.</p>
          <ModelNotes residual={result.openingResidualUsd} />
        </details>
      </>}
    </Card>
    <div id="replay-decision" tabIndex={-1} className="min-w-0 scroll-mt-24">
      <Decision symbol={instrument.symbol} limit={terms.limitPercent} amount={amount} setAmount={setAmount} date={second.date}
        preview={request.data} kept={kept} setKept={setKept} reset={reset} status={scenario ? status : 'Check your starting amounts.'} />
    </div>
  </div>;
}

function History({ instrument, days }: { instrument: Extract<ReplayInstrument, { eligible: true }>; days: ReplayDays }) {
  const load = useCallback((signal: AbortSignal) => getObservations(instrument, days, signal), [instrument, days]);
  const request = useReplayRead(load);
  const history = request.data;
  if (!history) return <ReplayStatus {...request} />;
  if (history.coverage.status === 'insufficient') return <Card className={`${card} mt-6`}>
    <h2 className="text-title">We need two observations to compare.</h2>
    <p className="mt-2 text-body text-ink-soft">Try a longer period or another asset.</p><HistoryInfo history={history} />
    <Button variant="secondary" onClick={request.reload}>Reload history</Button>
  </Card>;
  return <Scenario history={history} reload={request.reload} />;
}

function Explore({ id, context }: { id: string; context: string }) {
  const request = useReplayRead(getLabCatalog);
  const navigate = useNavigate();
  const [days, setDays] = useState<ReplayDays>('30');
  if (!request.data) return <ReplayStatus {...request} loading="Checking available assets…" />;
  const assets = request.data.instruments;
  const instrument = assets.find(i => i.id === id);
  return <>
    <div className="mt-5 flex flex-wrap items-end gap-4">
      <label className={`${labelClass} w-full sm:w-72`}>Asset
        <select className="field mt-1" value={instrument?.id ?? ''} onChange={event => navigate(`/replay/${event.target.value}${context}`)}>
          {!instrument && <option value="" disabled>Choose an asset</option>}
          {assets.filter(i => i.eligible).map(i => <option key={i.id} value={i.id}>{i.name} ({i.symbol})</option>)}
          <optgroup label="Unavailable · see why">
            {assets.filter(i => !i.eligible).map(i => <option key={i.id} value={i.id}>{i.name} ({i.symbol})</option>)}
          </optgroup>
        </select>
      </label>
      {instrument?.eligible && <div className="flex flex-wrap gap-2" role="group" aria-label="Previous UTC days">
        {instrument.days.map(d => <RangePill key={d} active={days === d} onClick={() => setDays(d)}>{d} days</RangePill>)}
      </div>}
    </div>
    {instrument?.eligible ? <History key={`${id}:${days}`} instrument={instrument} days={days} /> :
      <p className="mt-6 max-w-prose text-body" role="status">{instrument?.explanation ?? 'This asset isn’t in the replay catalog. Choose another asset above.'}</p>}
  </>;
}

export function Replay({ guided = false }: { guided?: boolean }) {
  const { assetId } = useParams();
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const id = guided ? 'raydium' : assetId;
  const back = replayReturn(search, id);
  const context = replayContext(search, id);
  const mission = id === 'raydium' ? 'solana-pools' : id === 'ethereum' ? 'blockchain-programs' : !id || id === 'bitcoin' ? 'coin-prices' : null;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      {state?.returnToChart ? <button type="button" className={courseLink} onClick={() => void navigate(-1)}>Back to chart</button> : <BackLink to={back.to}>{back.label}</BackLink>}
      <Link className={courseLink} to={`${guided ? '/replay' : '/replay/guided/raydium'}${context}`}>{guided ? 'Explore other assets' : 'Try the guided RAY lesson'}</Link>
    </div>
    <CourseHeading>{guided ? 'How much more RAY fits?' : 'Market Replay Lab'}</CourseHeading>
    <p className="mt-2 text-body text-ink-soft">Practice with past prices. No trades, account changes or predictions.</p>
    {guided ? <Guided /> : assetId ? <Explore id={assetId} context={context} /> : <Card className="mt-6 max-w-3xl p-5 sm:p-6">
      <h2 className="text-title">What would your money have been worth?</h2>
      <p className="mt-2 text-body text-ink-soft">A replay lets you visit two dates with a pretend investment. Start with $100 in virtual cash. See what changed, then try a different decision.</p>
      <ButtonLink className="mt-4" to={`/replay/guided/raydium${context}`}>Start a guided replay</ButtonLink>
      <div className="mt-5 border-t-2 border-line pt-3">
        <Link className={courseLink} to={`/replay/bitcoin${context}`}>Explore a historical market</Link>
        <p className="text-caption text-ink-soft">Choose an asset and step through the available dates. Compare investing with keeping cash.</p>
        <Link className={`${courseLink} mt-3`} to="/learn/three-dollars">Compare two portfolios · The $3 challenge</Link>
        <p className="text-caption text-ink-soft">Try the same purchase in two separate Solana examples.</p>
      </div>
    </Card>}
    <div className="mt-4 flex flex-wrap gap-x-5">
      <Link className={courseLink} to={mission ? `/learn/crypto/missions/${mission}` : '/learn/portfolio-mix'}>
        {mission === 'solana-pools' ? 'Learn about the RAY pool' : mission === 'blockchain-programs' ? 'Explore the Ethereum mission' : mission ? 'What gives a coin a price?' : 'Learn about allocation'}
      </Link>
      {guided && <Link className={courseLink} to="/learn/three-dollars">Compare with JUP in the $3 challenge</Link>}
    </div>
  </>;
}
