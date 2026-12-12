import { formatUsd } from '../lib/model';
import { practiceAssetTotal, practiceCash, practiceTotal } from '../lib/progress';
import { Icon } from '../components/Icon';
import { PracticePortfolio } from '../components/PracticePortfolio';
import { AuthGate } from '../components/TradeTicket';
import { ButtonLink, Card, Eyebrow } from '../components/ui';

export function Portfolio() {
  return (
    <>
      <header>
        <Eyebrow>Your portfolio</Eyebrow>
        <h1 className="mt-2 text-display">See the whole picture.</h1>
        <p className="mt-4 max-w-2xl text-body text-ink-soft">
          Cash and holdings, together. Get familiar with how a practice portfolio fits together.
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <PracticePortfolio showLink={false} />

          <Card className="p-7">
            <h2 className="text-title">Where the total comes from.</h2>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              Available cash is money kept ready to use. Holdings are the assets the example owns. Together they make
              the example total.
            </p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-control border-2 border-line bg-surface px-4 py-3">
                <dt className="text-eyebrow text-ink-soft">Available cash</dt>
                <dd className="num mt-1 text-num-md">{formatUsd(practiceCash)}</dd>
              </div>
              <div className="rounded-control border-2 border-line bg-surface px-4 py-3">
                <dt className="text-eyebrow text-ink-soft">In assets</dt>
                <dd className="num mt-1 text-num-md">{formatUsd(practiceAssetTotal)}</dd>
              </div>
              <div className="rounded-control border-2 border-line bg-surface px-4 py-3">
                <dt className="text-eyebrow text-ink-soft">Example total</dt>
                <dd className="num mt-1 text-num-md">{formatUsd(practiceTotal)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-caption text-ink-muted">
              {formatUsd(practiceCash)} plus {formatUsd(practiceAssetTotal)} is {formatUsd(practiceTotal)}. Market
              reference prices do not revalue these fictional holdings. No practice trades have been placed.
            </p>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-7">
            <h2 className="text-title">Your practice account</h2>
            <div className="mt-3">
              <AuthGate>
                <p className="text-caption font-bold text-ink-soft">
                  Your server practice portfolio (cash, holdings and average cost) will appear here once practice
                  trading is switched on for your account.
                </p>
              </AuthGate>
            </div>
          </Card>

          <Card className="p-7">
            <h2 className="text-title">Your mix tells a story.</h2>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              A portfolio includes the cash you keep and the assets you hold. The example mix helps you see how those
              parts add up.
            </p>
            <ButtonLink to="/learn/portfolio-mix" variant="secondary" className="mt-4 w-full">
              Understand your allocation
              <Icon name="arrow" size={16} />
            </ButtonLink>
            <p className="mt-3 text-caption text-ink-muted">This is an example, not a suggested portfolio.</p>
          </Card>

          <Card className="flex items-start gap-3 p-5">
            <Icon name="sparkle" size={20} className="mt-0.5 text-brand-text" />
            <p className="text-caption font-bold text-ink-soft">
              <strong className="block text-body font-extrabold text-ink">You can pause here.</strong>
              Getting to know your portfolio is a useful step on its own.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
