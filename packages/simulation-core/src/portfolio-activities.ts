import DecimalJs from 'decimal.js';
import type { FinancialReceipt, LearningCard, LearningQuestion, PracticeObservation, PracticeRead, PracticeRound, StudyEvidence, StudyMovement, PortfolioLearning, PrivateBuyContent } from '@fledge/contracts';
import { averageCost, practiceNumeric, matchesPracticeSource, practicePolicy, practiceSource, valuePortfolio, calculateTrade, noRules, afterTrade, SimulationError } from './index';
import { hypotheticalPortfolioMove, observedPercentageChange } from './study';

const Decimal = DecimalJs.clone({ precision: 160, rounding: DecimalJs.ROUND_HALF_EVEN });
const symbol = (id: string) => ({ bitcoin: 'BTC', ethereum: 'ETH', solana: 'SOL', 'jupiter-exchange-solana': 'JUP', raydium: 'RAY' }[id] ?? id);
const pct = (n: string) => new Decimal(n).toSignificantDigits(5).toFixed() + '%';
type Answer = { question: LearningQuestion; hint: string; feedback: Record<string, string>; correctChoiceId: string };
export type StudyActivity = { courseId: string; contentVersion: string; activityId: string; missionId: null; title: string;
  cards: LearningCard[]; questions: Answer[]; sources: LearningCard['sources']; resource: null };

// Only the public question travels to a signed-in browser. Device-only practice uses the same definitions locally.
function question(id: string, prompt: string, options: [string, string, string][], key: string, hint: string): Answer {
  const shift = Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0) % options.length;
  const ordered = [...options.slice(shift), ...options.slice(0, shift)];
  const choices = ordered.map(([, text], i) => ({ id: `option-${i + 1}`, text }));
  return { question: { id: `study-${id}`, prompt, choices, kind: 'single-choice', xp: 0 }, hint,
    correctChoiceId: choices[ordered.findIndex(([k]) => k === key)]!.id,
    feedback: Object.fromEntries(choices.map(({ id }, i) => [id, ordered[i]![2]])) };
}

export const portfolioTopics = [
  { id: 'portfolio-cash', title: 'Where is your practice money?' },
  { id: 'portfolio-fractional', title: 'Why is this less than one coin?' },
  { id: 'portfolio-average-cost', title: 'What did the units cost?' },
  { id: 'portfolio-sale', title: 'What changes when you sell?' },
  { id: 'portfolio-concentration', title: 'How much is in one asset?' },
  { id: 'portfolio-diversification', title: 'Do more tokens mean more diversification?' },
  { id: 'portfolio-movement', title: 'How did prices affect my total?' },
  { id: 'portfolio-rules', title: 'Why might cash not be enough?' },
  { id: 'portfolio-paper', title: 'Have I made a gain if I haven’t sold?' },
  { id: 'portfolio-example', title: 'Where does the money go?' },
  { id: 'portfolio-demo', title: 'Why did $100 move less than RAY?' }
] as const;
export type PortfolioTopic = typeof portfolioTopics[number]['id'];
export const isPortfolioTopic = (value: string): value is PortfolioTopic => portfolioTopics.some(item => item.id === value);
const version = 'portfolio-learning-v1';
const source = { label: 'CFPB youth financial education', publisher: 'Consumer Financial Protection Bureau', url: 'https://www.consumerfinance.gov/consumer-tools/educator-tools/youth-financial-education/learn/financial-knowledge-decision-making-skills/' };
const finra = { label: 'Capital gains explained', publisher: 'FINRA Investor Education', url: 'https://www.finra.org/investors/insights/capital-gains-explained' };
const allocationSource = { label: 'Asset allocation and diversification', publisher: 'Investor.gov', url: 'https://www.investor.gov/introduction-investing/getting-started/asset-allocation' };
const usd = (value: string) => {
  const amount = new Decimal(value);
  return `${amount.lt(0) ? '−' : ''}$${!amount.isZero() && amount.abs().lt('0.01') ? amount.abs().toSignificantDigits(4).toFixed() : amount.abs().toFixed(2)}`;
};
export type StudyRecords = { round: PracticeRound; positions: PracticeRead['positions']; observations: PracticeObservation[];
  receipts: Pick<FinancialReceipt, 'roundId' | 'instrumentId' | 'receiptId' | 'filledAt' | 'action' | 'units' | 'amountUsd' | 'acceptedPrice' | 'basisRemovedUsd' | 'realizedPnlUsd' | 'policyVersion' | 'snapshot' | 'roundingResidualUsd'>[];
  incompleteHistory?: boolean; latestUnsupported?: boolean };
type Receipt = StudyRecords['receipts'][number];
function validReceipt(r: Receipt, round: PracticeRound) {
  return r.roundId === round.roundId && r.policyVersion === round.policyVersion && r.filledAt >= round.createdAt &&
    r.instrumentId === r.snapshot.instrumentId && matchesPracticeSource(r.snapshot) && new Decimal(r.acceptedPrice).eq(r.snapshot.decimalPrice) &&
    new Decimal(r.units).times(r.acceptedPrice).plus(r.roundingResidualUsd).eq(r.amountUsd) &&
    (r.action !== 'sell' || new Decimal(r.amountUsd).minus(r.basisRemovedUsd).eq(r.realizedPnlUsd));
}
function receiptSource(r: Receipt) {
  const s = r.snapshot;
  return `Filled ${r.filledAt} · ${r.acceptedPrice} USD per ${symbol(r.instrumentId)} · ${s.sourceId} · ${s.unitBasisVersion} · provider update ${s.providerUpdatedAt} · retrieved ${s.retrievedAt} · rounding difference ${r.roundingResidualUsd} USD`;
}
function make(topic: PortfolioTopic, title: string, story: string, note: string, q: Answer, study: StudyEvidence, citation = source): StudyActivity {
  const card = { id: topic, title, note, story, historicalDate: null, sources: [citation], question: q.question, discoveries: [], study };
  return { courseId: 'portfolio-learning', contentVersion: version, activityId: topic, missionId: null, title, cards: [card], questions: [q], sources: [citation], resource: null };
}
function marks(o: PracticeObservation) {
  return Object.fromEntries(o.snapshots.map(s => [s.instrumentId, s]));
}
function reconciles(record: StudyRecords, o: PracticeObservation) {
  const { round, positions } = record;
  if (o.valuation.status !== 'complete' || !o.snapshots.every(matchesPracticeSource) || new Set(o.snapshots.map(s => s.instrumentId)).size !== o.snapshots.length || Date.parse(o.observedAt) < Date.parse(round.createdAt)) return false;
  const check = valuePortfolio({ ...round, positions }, marks(o), Date.parse(o.observedAt), practicePolicy);
  return check.status === 'complete' && new Decimal(check.totalValue).eq(o.valuation.totalValue) && new Decimal(check.cash).eq(o.valuation.cash) && new Decimal(check.holdingsValue).eq(o.valuation.holdingsValue)
    && new Decimal(check.realizedPnlUsd).eq(o.valuation.realizedPnlUsd) && new Decimal(check.unrealizedPnlUsd).eq(o.valuation.unrealizedPnlUsd)
    && check.holdings.length === o.valuation.holdings.length && check.holdings.every(h => o.valuation.holdings.some(saved => saved.instrumentId === h.instrumentId && saved.valueUsd === h.valueUsd && saved.allocationPercent === h.allocationPercent && saved.unrealizedPnlUsd === h.unrealizedPnlUsd));
}

// Value only the historical scenario. This never issues a preview, alters cash or authorizes a buy.
function buyingRoom(record: StudyRecords, o: PracticeObservation, id: PracticeObservation['snapshots'][number]['instrumentId']) {
  const { round, positions } = record, data = marks(o);
  const quote = data[id];
  if (!quote) return null;
  let low = 0n, high = BigInt(Decimal.min(round.cash, practiceNumeric.maxUsd).times(100).floor().toFixed());
  while (low < high) {
    const mid = (low + high + 1n) / 2n;
    try {
      calculateTrade({ ...round, positions }, { contractVersion: '1', action: 'buy', instrumentId: id, amountUsd: new Decimal(mid.toString()).div(100).toFixed(), closePosition: false, privateContent: { reason: 'learn' } }, quote, data, round.rules, Date.parse(o.observedAt), practicePolicy);
      low = mid;
    } catch (error) { if (!(error instanceof SimulationError)) throw error; high = mid - 1n; }
  }
  return new Decimal(low.toString()).div(100).toFixed(2);
}

export function buildPortfolioActivity(topic: PortfolioTopic, record?: StudyRecords): StudyActivity | null {
  if (topic === 'portfolio-example') return make(topic, 'Where does the money go?',
    'Imagine keeping $70 in cash, with $20 in one holding and $10 in another. A holding is the part you own. What you can spend now and what you own altogether are different.',
    'A purchase swaps cash for units. Spending $30 is not automatically a $30 loss.',
    question('example-total', 'How much is this whole practice portfolio worth?', [
      ['cash', '$70', 'That’s what you can spend. The holdings are still part of what you own.'],
      ['all', '$100', '$70 cash + $20 + $10 in holdings = $100. Only $70 is available to spend.'],
      ['assets', '$30', 'That counts only the holdings. Include unspent cash too.']], 'all', 'Count all three amounts once.'),
    { kind: 'example', policy: 'virtual USD', references: [], facts: ['Cash $70 · Holdings $20 and $10'], detail: [], mix: { cash: '70', holdings: '30' } });
  if (!record || record.round.status !== 'active' || record.round.policyVersion !== practiceNumeric.version) return null;
  const { round, positions } = record;
  if (positions.some(p => practiceSource(p.instrumentId)?.unitBasisVersion !== p.unitBasisVersion)) return null;
  const receipts = record.receipts.filter(r => validReceipt(r, round));
  const observations = record.observations.filter(o => o.roundId === round.roundId && o.policyVersion === round.policyVersion && o.roundVersion === round.stateVersion);
  const latest = !record.latestUnsupported && observations[0] === record.observations[0] ? observations[0] : undefined;
  const complete = latest?.valuation.status === 'complete' && reconciles(record, latest) ? latest : undefined;
  const refs = [round.roundId, ...(complete ? [complete.observationId] : [])];
  if (topic === 'portfolio-cash' && complete?.valuation.status === 'complete') {
    const value = complete.valuation;
    const amounts = [...new Set([value.totalValue, value.cash, value.holdingsValue, new Decimal(value.totalValue).plus(value.holdingsValue).toFixed(), new Decimal(value.totalValue).plus(1).toFixed()].map(usd))].slice(0, 3);
    const q = question('portfolio-cash-total', 'At this saved check, how much was the whole practice portfolio worth (rounded)?',
      amounts.map((item, index) => [`amount-${index + 1}`, item, index === 0 ? `${usd(value.cash)} cash plus ${usd(value.holdingsValue)} in holdings gives ${usd(value.totalValue)} in all, using unrounded values.` : item === usd(value.cash) ? 'That’s what you could spend. Include your holdings too.' : item === usd(value.holdingsValue) ? 'That counts just the holdings. Unspent cash still belongs to you.' : 'Count each part only once.']), 'amount-1', 'Add the saved virtual cash and marked holding values.');
    return make(topic, 'Where is your practice money?', 'This is your own saved practice round, not a market forecast. The prices and retrieval times are pinned to this valuation.',
      'Cash still belongs in the portfolio when it is not invested. Missing marks never count as zero.', q,
      { kind: 'personal', policy: round.policyVersion, observedAt: complete.observedAt, references: refs, facts: [`Available cash: ${usd(value.cash)} virtual USD.`, `Marked holdings: ${usd(value.holdingsValue)}.`, ...value.holdings.map(h => `${symbol(h.instrumentId)}: ${usd(h.valueUsd)} · ${pct(h.allocationPercent)} of the total.`)], detail: [`Cash ${value.cash} · holdings ${value.holdingsValue} USD`, ...complete.snapshots.map(s => `${s.instrumentId}; ${s.sourceId}; ${s.unitBasisVersion}; USD; updated ${s.providerUpdatedAt}; retrieved ${s.retrievedAt}`)], mix: { cash: value.cash, holdings: value.holdingsValue } });
  }
  if (topic === 'portfolio-fractional') {
    const held = positions.find(p => new Decimal(p.units).gt(0) && new Decimal(p.units).lt(1));
    if (!held) return null;
    const buy = receipts.find(r => r.instrumentId === held.instrumentId && r.action === 'buy');
    const q = question('portfolio-fractional-units', `You hold ${held.units} ${symbol(held.instrumentId)}. What does an amount below 1 mean?`,
      [['fraction', 'A fraction of one unit', 'Correct. The simulation records fractional units; it does not round them up to a whole coin.'], ['missing', 'The holding has not counted yet', 'The saved position is a positive fractional quantity.'], ['rounded', 'Fledge rounds every holding up to one coin', 'The saved quantity is fractional. It is not rounded up.']], 'fraction', 'Read the saved unit quantity: it is above zero and below one.');
    return make(topic, 'Why is this less than one coin?', 'Divide the virtual dollars spent by the price of one unit to work out how many units a purchase added.',
      'For example, $5 at $20 per unit buys a quarter of a unit. Fractional buys round down to 18 decimal places. Practice units have no cash value.', q,
      { kind: 'personal', policy: round.policyVersion, references: [round.roundId, ...(buy ? [buy.receiptId] : [])], facts: [
        ...(buy ? [`One purchase: ${usd(buy.amountUsd)} ÷ $${buy.acceptedPrice} per unit → ${buy.units} ${symbol(buy.instrumentId)}.`] : []),
        `Still held: ${held.units} ${symbol(held.instrumentId)}.`], detail: [held.unitBasisVersion, ...(buy ? [receiptSource(buy)] : [])] });
  }
  if (topic === 'portfolio-average-cost') {
    const held = positions.find(p => new Decimal(p.units).gt(0) && receipts.filter(r => r.instrumentId === p.instrumentId && r.action === 'buy').length >= 2) ?? positions.find(p => new Decimal(p.units).gt(0));
    if (!held) return null;
    const average = averageCost(held, practiceNumeric);
    if (!average) return null;
    const q = question('portfolio-weighted-average-cost', `Your remaining ${symbol(held.instrumentId)} units cost ${usd(average)} each on average. What does that summarize?`,
      [['basis', 'Remaining cost basis divided by the units still held', 'Correct. The practice policy carries a weighted average across purchases and removes proportional basis when units are sold.'], ['last', 'Only the latest purchase price', 'The average combines position basis and units; it is not just the last fill.'], ['market', 'The latest market price', 'Purchase cost and the current reference price are different.']], 'basis', 'Compare the remaining position basis with its units.');
    const buys = receipts.filter(r => r.instrumentId === held.instrumentId && r.action === 'buy');
    if (!buys.length) return null;
    return make(topic, 'What did the units cost?', `For ${symbol(held.instrumentId)}, the cost left with your units is called remaining basis. Each unit counts equally, even when purchases differ in size.`,
      'Example: 0.5 unit at $4 and 1.5 at $8 cost $2 + $12 = $14 for 2 units. That’s $7 each, not the $6 average of the price tags. Partial sales remove a proportional share of cost. This is practice accounting, not tax reporting.', q,
      { kind: 'personal', policy: round.policyVersion, references: [round.roundId, ...buys.slice(0, 3).map(r => r.receiptId)], facts: [...buys.slice(0, 3).map(r => `Purchase: ${r.units} units at ${usd(r.acceptedPrice)} each · ${usd(r.amountUsd)} spent.`), `Still held: ${held.units} units · ${usd(held.remainingBasisUsd)} remaining basis.`], detail: [held.unitBasisVersion, `Exact remaining cost: ${held.remainingBasisUsd} USD. Recent purchases shown, newest first. Sales can change what remains.`, ...buys.slice(0, 3).map(receiptSource)] }, finra);
  }
  if (topic === 'portfolio-sale') {
    const sale = receipts.find(r => r.action === 'sell');
    if (!sale) return null;
    const q = question('portfolio-sale-proceeds', `Your recorded sale had ${usd(sale.amountUsd)} proceeds and ${usd(sale.realizedPnlUsd)} realized gain or loss. What does the realized result describe?`,
      [['difference', 'Sale proceeds minus the cost basis removed', 'Correct. Proceeds are not the same as profit; the removed basis matters.'], ['proceeds', 'All sale proceeds are profit', 'Part of the proceeds represented the sold units’ original cost basis.'], ['purchase', 'Buying the asset was automatically a realized loss', 'Buying exchanges cash for a holding; it is not automatically a realized loss.']], 'difference', 'Compare the proceeds with the sold units’ removed cost basis.');
    const left = complete?.valuation.holdings.find(h => h.instrumentId === sale.instrumentId);
    return make(topic, 'What changes when you sell?', `You sold ${sale.units} ${symbol(sale.instrumentId)}. Proceeds are the cash received. The sold units took some of their original cost with them.`,
      `Realized describes units sold. ${left ? `At the saved check on ${complete!.observedAt}, the ${symbol(sale.instrumentId)} still held had ${usd(left.unrealizedPnlUsd)} unrealized result, which can change.` : 'Any remaining units are accounted for separately.'} Example: sell a unit that cost $10 for $8 and the result is a $2 loss. Virtual results cannot be redeemed.`, q,
      { kind: 'personal', policy: sale.policyVersion, references: [sale.receiptId, sale.roundId, ...(left ? [complete!.observationId] : [])], facts: [`Proceeds: ${usd(sale.amountUsd)} virtual USD.`, `Basis removed: ${usd(sale.basisRemovedUsd)}.`, `Realized result: ${usd(sale.realizedPnlUsd)}.`], detail: [receiptSource(sale), `Exact result: ${sale.amountUsd} − ${sale.basisRemovedUsd} = ${sale.realizedPnlUsd} USD.`] }, finra);
  }
  if (topic === 'portfolio-concentration' && complete?.valuation.status === 'complete') {
    const mark = [...complete.valuation.holdings].sort((a, b) => new Decimal(b.valueUsd).cmp(a.valueUsd))[0];
    if (!mark) return null;
    const cap = round.rules.maxAllocationPercent;
    const room = cap ? buyingRoom(record, complete, mark.instrumentId) : null;
    const q = question('portfolio-concentration-denominator', `Which amount do you divide the ${symbol(mark.instrumentId)} value by to find its share?`,
      [['whole', 'The whole portfolio, including unspent cash', 'Correct. Allocation is measured against the total portfolio, including virtual cash.'], ['holding', 'Only that one holding', 'That would make any positive holding 100%.'], ['purchase', 'Only the amount originally spent', 'Purchase cost is not the whole current portfolio value.']], 'whole', 'Include cash and all marked holdings in the total.');
    return make(topic, 'How much is in one asset?', `${symbol(mark.instrumentId)} was your largest holding. Its share of the total is called its allocation.`,
      `If $20 rises to $22 alongside $80 cash, its share becomes $22 out of $102. No extra units needed. ${cap ? `Your ${cap}% cap limits new buys. It doesn’t force a sale or establish a safe mix.` : 'This round has no per-asset limit.'}`, q,
      { kind: 'personal', policy: round.policyVersion, observedAt: complete.observedAt, references: [complete.observationId, round.roundId], facts: [`Holding value: ${usd(mark.valueUsd)}.`, `Portfolio: ${usd(complete.valuation.totalValue)}.`, `Allocation: ${pct(mark.allocationPercent)}.`, cap ? `Practice limit: ${cap}%. At these marks, cash and rules allowed up to $${room} more without an exception. This is not a quote.` : 'No allocation limit set.'], detail: complete.snapshots.map(s => `${s.instrumentId}; ${s.sourceId}; retrieved ${s.retrievedAt}`) }, allocationSource);
  }
  if (topic === 'portfolio-diversification' && complete?.valuation.status === 'complete' && positions.filter(p => new Decimal(p.units).gt(0)).length >= 2) {
    const weights = complete.valuation.holdings.filter(h => new Decimal(h.valueUsd).gt(0)).map(h => `${symbol(h.instrumentId)} ${pct(h.allocationPercent)}`);
    const q = question('portfolio-token-count-diversification', 'Does having several different token names by itself prove a portfolio is diversified?',
      [['no', 'No. Names and weights do not calculate correlation or overall risk.', 'Correct. A token count is not a correlation or risk analysis. Solana tokens may share ecosystem exposure.'], ['yes', 'Yes. Each new token removes all shared exposure.', 'Different names do not automatically remove shared exposure.'], ['safe', 'Yes. Three assets are universally safe.', 'No asset count establishes that a mix is universally safe.']], 'no', 'Has this app calculated correlations or a personal risk score?');
    return make(topic, 'Do more tokens mean more diversification?', 'Diversifying means spreading exposure. The sizes of the holdings matter as well as their names.',
      'Different tokens can share an ecosystem. Fledge has not calculated their correlations or a personal risk score and does not recommend which asset to buy.', q,
      { kind: 'personal', policy: round.policyVersion, observedAt: complete.observedAt, references: [complete.observationId, round.roundId], facts: [...weights, `Cash: ${usd(complete.valuation.cash)} of ${usd(complete.valuation.totalValue)}.`], detail: ['Correlation measures how prices tend to move together. This check only shows one point in time.'] }, allocationSource);
  }
  if (topic === 'portfolio-paper' && complete) {
    const mark = complete.valuation.holdings[0];
    const held = positions.find(p => p.instrumentId === mark?.instrumentId);
    if (!mark || !held) return null;
    return make(topic, 'Have I made a gain if I haven’t sold?', 'Compare what your remaining units cost with what they were worth at the saved price.',
      `Their difference was ${usd(mark.unrealizedPnlUsd)}. It’s called unrealized because you still own the units. A $10 holding valued at $8 has a $2 paper loss; at $12 it has a $2 paper gain. Neither changes your cash.`,
      question('paper-change', 'Which figure could change with the next price, even without a sale?', [
        ['basis', 'The cost of the units already bought', 'The receipt keeps the accepted terms. The latest price cannot rewrite them.'],
        ['paper', 'The gain or loss on the units still held', `Yes. ${usd(mark.valueUsd)} in value minus ${usd(held.remainingBasisUsd)} in remaining cost is ${usd(mark.unrealizedPnlUsd)} at this check, before display rounding.`],
        ['cash', 'The unspent virtual cash', 'The price changes the holding’s value. It doesn’t spend or add cash.']], 'paper', 'Which number depends on the new market price?'),
      { kind: 'personal', policy: round.policyVersion, observedAt: complete.observedAt, references: refs, facts: [`${symbol(mark.instrumentId)} · remaining cost ${usd(held.remainingBasisUsd)} · value ${usd(mark.valueUsd)}`], detail: [`Value ${mark.valueUsd} − cost ${held.remainingBasisUsd} USD` ] }, finra);
  }
  if (topic === 'portfolio-rules') {
    const { maxBuyUsd, maxAllocationPercent, allowlist, lossThresholdUsd } = round.rules;
    if (!round.paused && !maxBuyUsd && !maxAllocationPercent && !allowlist && !lossThresholdUsd) return null;
    const facts = [`Practice cash ${usd(round.cash)} · started with ${usd(round.startingCash)}`];
    if (maxBuyUsd) facts.push(`Each buy: up to ${usd(maxBuyUsd)}.`);
    if (maxAllocationPercent) facts.push(`One asset: up to ${maxAllocationPercent}% of the total after a buy.`);
    if (allowlist) facts.push(`Allowed for buys: ${allowlist.map(symbol).join(', ') || 'none'}.`);
    if (lossThresholdUsd) {
      facts.push(`Pause at a loss of ${usd(lossThresholdUsd)} from the starting balance.`);
      if (complete?.valuation.status === 'complete') facts.push(`At the saved check: ${usd(complete.valuation.totalValue)} including holdings. Round change: ${usd(complete.valuation.roundPnlUsd)}.`);
      else facts.push('No complete check for this state. Missing prices cannot establish a loss.');
    }
    if (round.paused) facts.push(round.pauseReason === 'loss' ? 'Paused after a loss check.' : 'Manually paused.');
    const review = round.guidedLinkId ? 'Your parent reviews a pause. Approval for a specific limit never spends money: only you confirm a fresh preview.' : 'You review a pause in Portfolio. A fresh preview still needs your confirmation.';
    return make(topic, 'Why might cash not be enough?', 'Cash tells you what is available. Your practice rules also check which purchases fit.',
      `If a holding grows faster than the total, less room may remain under its cap. A loss pause stays on after a recovery until reviewed and resumed. Eligible sales can still work. ${review}`,
      question('rule-check', round.paused ? 'If the price recovers, what happens to a paused round?' : 'What does having enough cash tell you about a purchase?', [
        ['automatic', round.paused ? 'Buys resume as soon as the total rises.' : 'Every affordable buy fits the rules.', 'Cash is only one check. A pause doesn’t clear itself, even if prices recover.'],
        ['review', round.paused ? 'Buys stay paused until review and an eligible resume.' : 'The cash check can pass while another rule still blocks it.', review],
        ['sell', 'Fledge automatically sells holdings to keep the rules.', 'A cap or pause can block new buys. It never forces a sale.']], 'review', 'A practice safeguard can stop a new purchase without changing existing units.'),
      { kind: 'personal', policy: round.policyVersion, observedAt: complete?.observedAt, references: [...refs, `rules-${round.ruleVersion}`], facts, detail: [review, 'Even with permission, a fresh eligible price and enough practice cash are required. A pause cannot be bypassed.'] });
  }
  if (topic === 'portfolio-movement' && complete?.valuation.status === 'complete' && complete.valuation.holdings.length) {
    const later = complete.valuation, endMarks = marks(complete);
    for (const earlier of observations.slice(1).reverse()) {
      if (earlier.valuation.status !== 'complete' || earlier.observedAt >= complete.observedAt || !reconciles(record, earlier)) continue;
      const before = earlier.valuation, startMarks = marks(earlier);
      if (receipts.some(r => r.filledAt > earlier.observedAt && r.filledAt <= complete.observedAt)) continue;
      if (!later.holdings.every(({ instrumentId }) => {
        const a = startMarks[instrumentId], b = endMarks[instrumentId];
        return a?.providerUpdatedAt && b?.providerUpdatedAt && Date.parse(a.providerUpdatedAt) < Date.parse(b.providerUpdatedAt);
      })) continue;
      const holding = later.holdings.find(h => !new Decimal(startMarks[h.instrumentId]!.decimalPrice).eq(endMarks[h.instrumentId]!.decimalPrice));
      if (!holding) continue;
      const id = holding.instrumentId, first = startMarks[id]!, last = endMarks[id]!;
      // The four independent examples must all fit the same numeric policy.
      if (new Decimal(first.decimalPrice).times(practiceNumeric.maxUnits).lt(80)) continue;
      const contributions = later.holdings.map(h => {
        const asset = h.instrumentId, prior = before.holdings.find(p => p.instrumentId === asset)!;
        return `${symbol(asset)}: ${usd(prior.valueUsd)} → ${usd(h.valueUsd)} · contribution ${usd(new Decimal(h.valueUsd).minus(prior.valueUsd).toFixed())}.`;
      });
      const alternatives: StudyMovement['alternatives'] = [];
      for (const spent of ['10', '20', '50', '80']) {
        const empty = { startingCash: '100', cash: '100', positions: [], paused: false };
        const trade = calculateTrade(empty, { contractVersion: '1', action: 'buy', instrumentId: id, amountUsd: spent, closePosition: false, privateContent: { reason: 'learn' } }, first, { [id]: first }, noRules, Date.parse(earlier.observedAt), practicePolicy);
        const result = valuePortfolio(afterTrade(empty, trade), { [id]: last }, Date.parse(complete.observedAt), practicePolicy);
        if (result.status === 'complete') alternatives.push({ spent, cash: result.cash, value: result.holdingsValue, total: result.totalValue });
      }
      return movementActivity({ kind: 'personal', policy: round.policyVersion, observedAt: complete.observedAt, references: [round.roundId, earlier.observationId, complete.observationId],
        detail: [`Saved checks ${earlier.observedAt} and ${complete.observedAt} · unchanged round version ${round.stateVersion}.`, ...later.holdings.map(h => {
          const asset = h.instrumentId, a = startMarks[asset]!, b = endMarks[asset]!;
          return `${symbol(asset)} · ${positions.find(p => p.instrumentId === asset)!.units} units × ${a.decimalPrice} then ${b.decimalPrice} USD · ${a.sourceId} · ${a.unitBasisVersion} · updates ${a.providerUpdatedAt}, ${b.providerUpdatedAt} · retrieved ${a.retrievedAt}, ${b.retrievedAt}`;
        })], facts: [],
        movement: { symbol: symbol(id), identity: `${last.sourceId} · ${last.unitBasisVersion} · ${last.mint ?? 'coin reference'}`, points: [
          { at: first.providerUpdatedAt!, price: first.decimalPrice, retrievedAt: first.retrievedAt }, { at: last.providerUpdatedAt!, price: last.decimalPrice, retrievedAt: last.retrievedAt }], alternatives } },
        before.cash, before.holdingsValue, later.holdingsValue, contributions);
    }
  }
  return null;
}

export function movementActivity(evidence: StudyEvidence & { movement: StudyMovement }, cash: string, initial: string, final: string, contributions: string[] = []) {
  const personal = evidence.kind === 'personal', topic = personal ? 'portfolio-movement' : 'portfolio-demo';
  const { points: [a, b], symbol: ticker } = evidence.movement;
  const before = new Decimal(cash).plus(initial).toFixed(), after = new Decimal(cash).plus(final).toFixed();
  const price = observedPercentageChange(a.price, b.price), change = observedPercentageChange(before, after);
  const up = new Decimal(price.absoluteUsd).gt(0);
  const asset = contributions.length > 1 ? 'your holdings' : ticker;
  const opening = `${usd(before)} in total: ${usd(cash)} cash and ${usd(initial)} in ${asset}.`;
  const title = personal ? 'How did prices affect my total?' : 'Why did $100 move less than RAY?';
  const note = 'Cash stayed still. Each holding contributed its own change in value. Putting more of a fixed amount into one asset instead of cash magnifies both rises and falls in that asset. Two observations don’t explain why a price moved or predict what comes next.';
  const activity = make(topic, title, personal ? 'Two saved checks. The same units, with no trades in between.' : 'Imagine a $100 portfolio using two recorded RAY/USDC closes on Solana. The market prices are historical. The portfolio is an example.', note,
    question('movement-chart', `Which ${ticker} observation had the higher ${personal ? 'reference price' : 'closing price'}?`, [
      ['first', a.at, up ? 'Compare the two price labels. The first is smaller.' : `The first was higher. The price fell ${pct(new Decimal(price.percent).abs().toFixed())}.`],
      ['second', b.at, up ? `The second was higher. The price rose ${pct(price.percent)}.` : 'The second was lower. Read the vertical scale.']], up ? 'second' : 'first', 'Compare the USD price at each point. The higher point is worth more per unit.'),
    { ...evidence, stage: 'chart', facts: [opening], mix: { cash, holdings: initial } });
  const answer = question('movement-total', 'What happened to the whole portfolio?', [
    ['all', `Every dollar, even unspent cash, follows ${ticker}’s price.`, 'Only the units of that asset use its price. Cash stays fixed, and other holdings use their own prices.'],
    ['part', `Cash stayed fixed. The total became ${usd(after)}.`, `${usd(cash)} cash + ${usd(final)} in ${asset} = ${usd(after)}. ${ticker} moved ${pct(price.percent)} and the portfolio changed by ${usd(change.absoluteUsd)} (${pct(change.percent)}, rounded). Divide each change by its own starting value.`],
    ['none', 'The total could only change after a sale.', 'Cash stays the same, but you still own units whose value can change.']], 'part', 'Add the cash you kept to the later value of the units.');
  const transfer = hypotheticalPortfolioMove('200', '50', '-10');
  const follow = question('movement-apply', 'Now suppose $50 of $200 is invested. The asset falls 10%. What is the new total?', [
    ['whole', '$180', 'That subtracts 10% of all $200. The $150 in cash never moved.'], ['holding', '$45', 'That’s the new holding value. Remember the $150 in cash.'], ['part', usd(transfer.totalUsd), 'The holding loses $5, leaving $45. With $150 cash that’s $195, a 2.5% fall in the whole portfolio.']], 'part', 'Find 10% of $50 first.');
  activity.questions.push(answer, follow);
  const base = activity.cards[0]!;
  activity.cards.push({ ...base, id: `${topic}-total`, title: 'Follow the cash', story: opening, question: answer.question, study: { kind: evidence.kind, policy: evidence.policy, observedAt: evidence.observedAt, references: [], detail: evidence.detail, stage: 'total', facts: [`The same units were worth ${usd(final)} at the second check. No purchase or sale.`, ...contributions] } },
    { ...base, id: `${topic}-transfer`, title: 'Try it with a fall', story: 'Change the starting mix in a separate $100 example. Then try a new case below.', question: follow.question, study: { kind: 'example', policy: 'virtual USD', references: [], facts: [], detail: [], stage: 'transfer' } });
  return activity;
}

const reasonText: Record<PrivateBuyContent['reason'], string> = {
  learn: 'I want to learn how it works', 'understand-business': 'I want to understand the business',
  diversify: 'I’m spreading practice money out', other: 'Another reason'
};
const stamp = (iso: string) => iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC');

// Reason choices belong to the private recap only. Never attach free text or
// these choices to an exercise, shared receipt, link or notebook concept.
export function studyOverview(record: StudyRecords | undefined, time: Date, reasons: ReadonlyMap<string, PrivateBuyContent['reason']> = new Map()): PortfolioLearning {
  const to = time.toISOString(), from = new Date(time.getTime() - 7 * 86400000).toISOString();
  const facts: string[] = [];
  const transactions: PortfolioLearning['recap']['trades'] = [];
  const available = portfolioTopics.filter(t => t.id !== 'portfolio-demo' && buildPortfolioActivity(t.id, record));
  const priorities = ['portfolio-rules', 'portfolio-sale', 'portfolio-movement', 'portfolio-average-cost', 'portfolio-fractional', 'portfolio-cash'];
  if (record) {
    const { round } = record;
    const since = round.createdAt > from ? round.createdAt : from;
    const trades = record.receipts.filter(r => r.roundId === round.roundId && r.filledAt >= since && r.filledAt <= to).slice(0, 100);
    for (const t of trades) {
      const reason = t.action === 'buy' && reasons.get(t.receiptId);
      transactions.push({ at: t.filledAt, description: `${t.action === 'buy' ? 'Bought' : 'Sold'} ${t.units} ${symbol(t.instrumentId)} · ${usd(t.amountUsd)}${t.action === 'sell' ? ` · realized ${usd(t.realizedPnlUsd)}` : ''}`,
        ...(reason && { reason: reasonText[reason] }) });
    }
    const checks = record.observations.filter(o => o.roundId === round.roundId && o.observedAt >= since && o.observedAt <= to && o.policyVersion === round.policyVersion);
    facts.push(`Active round only · since ${stamp(since)}. Starting balance ${usd(round.startingCash)} is not a gain. Cash now: ${usd(round.cash)}.`);
    if (record.incompleteHistory || record.observations.length >= 100 || record.receipts.length >= 100) facts.push('Partial history: up to 100 recent checks and 100 transactions. Older or unsupported records may be missing.');
    facts.push(trades.length ? 'Trades changed cash and units. Buying moved cash into holdings; spending wasn’t a loss.' : 'No trades recorded in this period.');
    const complete = checks.filter(o => o.valuation.status === 'complete' && round.policyVersion === practiceNumeric.version &&
      (o.roundVersion === round.stateVersion ? reconciles(record, o) : o.roundVersion < round.stateVersion && o.snapshots.every(matchesPracticeSource)));
    const start = complete.at(-1), end = complete[0];
    if (end && start && end.observedAt !== start.observedAt) {
      const unchanged = start.roundVersion === end.roundVersion && end.roundVersion === round.stateVersion && !trades.some(t => t.filledAt > start.observedAt && t.filledAt <= end.observedAt);
      facts.push(`Observed ${usd(start.valuation.totalValue!)} at ${stamp(start.observedAt)} → ${usd(end.valuation.totalValue!)} at ${stamp(end.observedAt)}. Difference: ${usd(new Decimal(end.valuation.totalValue!).minus(start.valuation.totalValue!).toFixed())}. ${unchanged ? 'Units and cash were unchanged between these checks.' : 'The round changed or coverage is limited. This is not a price-only comparison.'}`);
    } else facts.push(end ? `Complete check at ${stamp(end.observedAt)}: ${usd(end.valuation.totalValue!)}. No comparison yet.` : 'No complete checks in this period. No return inferred.');
    if (record.latestUnsupported || (checks[0] && checks[0] !== end)) facts.push('Latest check incomplete or unsupported. Missing prices are not zero.');
    if (end?.valuation.status === 'complete') facts.push(`At the last complete check: ${usd(end.valuation.cash)} cash, ${usd(end.valuation.holdingsValue)} in holdings. ${end.valuation.holdings.map(h => `${symbol(h.instrumentId)} ${pct(h.allocationPercent)}`).join(' · ')}`);
    if (!available.some(t => t.id === 'portfolio-movement')) facts.push('To isolate price changes, we need two complete checks with the same units and cash, distinct market updates and a changed price. Try the recorded example anytime.');
    if (!round.paused) priorities.push(priorities.shift()!);
    if (record.receipts.length < 2) priorities.unshift('portfolio-fractional');
  } else facts.push('No active practice round. You can explore the examples and reflect without making a trade.');
  const rank = (id: string) => priorities.includes(id) ? priorities.indexOf(id) : 20;
  const opportunities = available.sort((a, b) => rank(a.id) - rank(b.id)).map(({ id, title }) => ({ id, title, personal: id !== 'portfolio-example' }));
  return { contractVersion: '1', opportunities, recap: { from, to, facts, trades: transactions, recent: [], review: opportunities[0]?.id ?? 'portfolio-demo' } };
}

export function portfolioNotebookItem(itemId: string, requestedVersion: string) {
  if (requestedVersion !== version) return null;
  if (itemId === 'portfolio-reflection') return { itemId, contentVersion: version, title: 'My weekly reflection',
    authoredNote: 'What surprised you, or what would you check next time?', sources: [source], missionId: 'portfolio-learning', cardId: itemId };
  const topic = portfolioTopics.find(item => item.id === itemId);
  if (!topic) return null;
  const authoredNote = topic.id === 'portfolio-rules' ? 'A pause blocks buys, even after a recovery. Permission for a specific limit cannot spend cash or bypass a pause.'
    : topic.id === 'portfolio-paper' ? 'Unrealized gain or loss compares the remaining units’ value with their remaining cost. It can change without a sale.'
    : topic.id === 'portfolio-average-cost' ? 'Weighted-average cost divides remaining cost basis by the units still held. It is not necessarily the last purchase price.'
    : topic.id === 'portfolio-sale' ? 'Sale proceeds and realized result are different. Realized result subtracts the cost basis removed.'
      : topic.id === 'portfolio-concentration' ? 'Allocation compares a holding with the full portfolio, including unspent cash. A practice limit is not a safety recommendation.'
        : topic.id === 'portfolio-fractional' ? 'Fractional units are recorded quantities below one whole unit.'
          : topic.id === 'portfolio-diversification' ? 'Different token names do not establish diversification or low correlation.'
            : 'A portfolio includes virtual cash and marked holdings. Market changes affect units held, not unspent cash.';
  const citation = ['portfolio-paper', 'portfolio-sale', 'portfolio-average-cost'].includes(itemId) ? finra : ['portfolio-concentration', 'portfolio-diversification'].includes(itemId) ? allocationSource : source;
  return { itemId, contentVersion: version, title: topic.title, authoredNote, sources: [citation], missionId: 'portfolio-learning', cardId: itemId };
}
