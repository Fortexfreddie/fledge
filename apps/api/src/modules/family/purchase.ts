import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import Decimal from 'decimal.js';
import { restrictionSchema, type ReferenceSnapshot, type Restriction, type SnapshotSet, type TradeCommand } from '@fledge/contracts';
import { calculateTrade, SimulationError, valuePortfolio, type ExecutionPolicy, type Portfolio } from '@fledge/simulation-core';
import { ApiError } from '../../platform/errors';
import type { Transaction } from '../../platform/database';
import { exceptions, rounds } from '../../platform/schema';
import { authority, dayMs, expireRequests, outstanding, staleAuthority } from './authority';

type Ask = { stateVersion: number; ruleVersion: number; breaches: string[]; sharedMessage?: string };

// Run the same engine for the fill, hypothetical impact and cent boundary.
// Only the two consented buy checks can ever be relaxed; never the allowlist.
export async function evaluate(tx: Transaction, round: typeof rounds.$inferSelect, portfolio: Portfolio,
  command: TradeCommand, accepted: ReferenceSnapshot, data: SnapshotSet, now: Date, policy: ExecutionPolicy,
  phase: 'preview' | 'confirm' | Ask) {
  const scope = await authority(tx, round);
  const rules = round.rules, ask = typeof phase === 'object' ? phase : undefined;
  const run = (input = command, limits = rules) => calculateTrade(portfolio, input, accepted, data, limits, now.getTime(), policy);
  if (!scope || command.action === 'sell') {
    if (command.approvalId || ask) throw staleAuthority();
    return { terms: run() };
  }
  const { linkId, revision, terms: agreement } = scope.agreement;
  if (ask && (ask.stateVersion !== round.stateVersion || ask.ruleVersion !== round.ruleVersion)) throw staleAuthority();
  let breaches: Restriction['breaches'];
  try {
    const terms = run();
    if (ask || command.approvalId) throw new ApiError(409, 'EXCEPTION_UNNECESSARY', 'Review again without an exception.');
    return { terms };
  } catch (error) {
    if (!(error instanceof SimulationError) || error.code !== 'RULE_BLOCKED') throw error;
    breaches = restrictionSchema.shape.breaches.parse(error.details?.breaches);
  }
  const id = command.instrumentId, D = Decimal.clone({ precision: policy.numeric.calculationPrecision });
  const amount = new D(command.amountUsd!);
  await expireRequests(tx, linkId, now);
  const [open] = await tx.select().from(exceptions).where(and(outstanding(linkId), eq(exceptions.instrumentId, id))).for('update');
  const eligible = agreement.exceptions && !breaches.includes('ASSET_ALLOWLIST');
  const grant = eligible && open?.status === 'approved' && open.revision === revision && open.learnerId === round.ownerId &&
    open.roundId === round.id && open.decidedAt && open.decidedAt <= now && open.expiresAt > now &&
    open.impact.instrumentId === id && amount.lte(open.impact.amountUsd) && breaches.every(b => open.impact.breaches.includes(b)) ? open : null;
  if (command.approvalId) {
    if (!grant || grant.id !== command.approvalId) throw staleAuthority();
    return { terms: run(command, { ...rules, maxBuyUsd: breaches.includes('MAX_BUY') ? null : rules.maxBuyUsd,
      maxAllocationPercent: breaches.includes('MAX_ALLOCATION') ? null : rules.maxAllocationPercent }), grant };
  }
  if (phase === 'confirm') throw staleAuthority();
  const before = valuePortfolio(portfolio, data, now.getTime(), policy);
  if (before.status !== 'complete') throw staleAuthority();
  const held = before.holdings.find(h => h.instrumentId === id);
  // This projection is never stored as a confirmable preview.
  const projection = run(command, { ...rules, maxBuyUsd: null, maxAllocationPercent: null, allowlist: null });
  let low = 0n, high = breaches.includes('ASSET_ALLOWLIST') ? 0n : BigInt(amount.times(100).toFixed(0));
  while (low < high) {
    const mid = (low + high + 1n) / 2n;
    try { run({ ...command, amountUsd: new D(mid.toString()).div(100).toFixed() }); low = mid; }
    catch (e) { if (!(e instanceof SimulationError) || e.code !== 'RULE_BLOCKED') throw e; high = mid - 1n; }
  }
  const impact = restrictionSchema.parse({ instrumentId: id, amountUsd: amount.toFixed(), breaches, rules,
    roundId: round.id, ruleVersion: round.ruleVersion, stateVersion: round.stateVersion,
    cash: portfolio.cash, heldUsd: held?.valueUsd ?? '0', allocationPercent: held?.allocationPercent ?? '0', totalValue: before.totalValue,
    price: accepted, resultingCash: projection.resultingCash, resultingAllocationPercent: projection.resultingAllocationPercent,
    resultingUnits: projection.position.units, maxAllowedBuyUsd: new D(low.toString()).div(100).toFixed(),
    overByUsd: breaches.includes('MAX_BUY') ? amount.minus(rules.maxBuyUsd!).toFixed() : '0',
    canRequest: eligible && !open, availableApprovalId: grant?.id ?? null, outstanding: !!open });
  if (!ask) throw new ApiError(409, 'RULE_BLOCKED', 'Review your guided limits.', { impact });
  if (!impact.canRequest || ask.breaches.join() !== breaches.join()) throw staleAuthority();
  const requestId = randomUUID();
  await tx.insert(exceptions).values({ id: requestId, linkId, revision, roundId: round.id, learnerId: round.ownerId,
    instrumentId: id, impact, status: 'pending', sharedMessage: ask.sharedMessage || null,
    createdAt: now, expiresAt: new Date(now.getTime() + dayMs) });
  return { requestId };
}
