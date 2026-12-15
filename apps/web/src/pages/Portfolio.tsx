import { Icon } from '../components/Icon';
import { PracticePortfolio } from '../components/PracticePortfolio';
import { usePractice } from '../components/PracticeProvider';
import { PracticeRules } from '../components/PracticeRules';
import { ArchivedRound, PracticeHistory } from '../components/PracticeHistory';
import { percent, usd, RuleSummary, Terms } from '../components/PracticeDetails';
import { Button, ButtonLink, Card, Eyebrow } from '../components/ui';

export function Portfolio() {
  const p = usePractice(), round = p.data?.round, value = p.observation?.valuation;
  const metrics = [
    ['Realized', usd(value?.realizedPnlUsd)], ['Unrealized', usd(value?.status === 'complete' ? value.unrealizedPnlUsd : null)],
    ['Round change', usd(value?.roundPnlUsd)]
  ];
  return <>
    <header>
      <Eyebrow>Your portfolio</Eyebrow>
      <h1 className="mt-2 text-display">See the whole picture.</h1>
      <p className="mt-4 max-w-2xl text-body text-ink-soft">Cash and holdings, together. Get familiar with how a practice portfolio fits together.</p>
      <ButtonLink variant="secondary" className="mt-4" to="/learn/portfolio">Learn from your portfolio <Icon name="arrow" size={16} /></ButtonLink>
    </header>
    <div className="mt-8 grid gap-6 lg:grid-cols-3">
      <div className="min-w-0 space-y-6 lg:col-span-2">
        <PracticePortfolio showLink={false} />
        <Card className="p-7 [overflow-wrap:anywhere]">
          <h2 className="text-title">Where the total comes from.</h2>
          <p className="mt-2 text-caption font-bold text-ink-soft">Your virtual cash plus the current value of your holdings makes up your total. Realized results come from sales. Unrealized results reflect what you still hold.</p>
          {round && <>
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              {metrics.map(([label, amount]) => <div key={label} className="rounded-control border-2 border-line bg-surface px-4 py-3">
                <dt className="text-eyebrow text-ink-soft">{label}</dt><dd className="num mt-1 text-num-md">{amount}</dd>
              </div>)}
            </dl>
            <p className="mt-3 text-caption text-ink-muted">Round return: {percent(value?.returnPercent)} · Amounts are rounded for display.</p>
            {p.receipt && <details className="mt-3"><summary className="cursor-pointer py-2 text-caption font-extrabold text-brand-text">Last confirmed receipt</summary>
              <Terms trade={p.receipt} /><Button variant="ghost" size="sm" onClick={p.dismiss}>Dismiss receipt</Button>
            </details>}
            <PracticeHistory key={`${round.roundId}:${round.stateVersion}`} round={round} />
          </>}
          {!!p.archived.length && <h3 className="mt-5 text-body font-extrabold">Archived rounds</h3>}
          {p.archived.map(r => <ArchivedRound key={r.roundId} round={r} />)}
        </Card>
      </div>
      <div className="min-w-0 space-y-6">
        <Card className="p-7">
          <h2 className="text-title">Your practice account</h2>
          {round?.guidedLinkId ? <div className="mt-3 space-y-3 text-caption">
            <p className="font-extrabold">Guided practice · {round.paused ? 'Purchases paused for parent review. Eligible sales are still available.' : 'You decide within these limits.'}</p>
            <RuleSummary rules={round.rules} />
            <p>Your parent manages future limits and resets. Only you confirm trades. Your reasons and notes stay private.</p>
            <ButtonLink variant="secondary" to="/family">Agreement &amp; requests</ButtonLink>
          </div> : round ? <PracticeRules key={`${round.roundId}:${round.stateVersion}`} round={round} /> : <p className="mt-3 text-caption font-bold text-ink-soft">
            {p.ready ? 'Start a round to set your own limits for buys, allocation and losses.' : 'Check your account to continue.'}
          </p>}
          {!p.guest && p.ready && <p className="mt-3 text-caption text-ink-muted">Saved to your account. Guest rounds stay on the original device.</p>}
        </Card>
        <Card className="p-7">
          <h2 className="text-title">Your mix tells a story.</h2>
          <p className="mt-2 text-caption font-bold text-ink-soft">A portfolio includes the cash you keep and the assets you hold. Your mix can change as prices move.</p>
          <ButtonLink to="/learn/portfolio-mix" variant="secondary" className="mt-4 text-xs w-full">Understand your allocation<Icon name="arrow" size={16} /></ButtonLink>
        </Card>
        <Card className="flex items-start gap-3 p-5">
          <Icon name="sparkle" size={20} className="mt-0.5 text-brand-text" />
          <p className="text-caption font-bold text-ink-soft"><strong className="block text-body font-extrabold text-ink">You can pause here.</strong>Getting to know your portfolio is a useful step on its own.</p>
        </Card>
      </div>
    </div>
  </>;
}
