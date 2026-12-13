import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { capabilities } from '../src/lib/capabilities.ts';
import { estimateUnits, isUsdAmountInput } from '../src/lib/decimal.ts';
import type { CatalogInstrument } from '../src/lib/market.ts';
import {
  TradeApiError,
  describeDisabledReasons,
  fetchServerPortfolio,
  mapTradeError,
  reviewSentence
} from '../src/lib/trading.ts';

const instrument = (overrides: Partial<CatalogInstrument>): CatalogInstrument => ({
  id: 'bitcoin',
  symbol: 'BTC',
  name: 'Bitcoin',
  classification: 'crypto-market-reference',
  sourcePattern: 'coin-reference',
  unitBasis: 'coin',
  network: null,
  mint: null,
  caveat: 'fixture',
  tradeEnabled: false,
  validationStatus: 'unvalidated',
  disabledReasons: ['OPEN-01_SOURCE_COVERAGE'],
  ...overrides
});

describe('capabilities (fixture-shaped)', () => {
  it('keeps trading off while the server says unvalidated/disabled', () => {
    assert.equal(capabilities.canTrade(instrument({})), false);
    assert.equal(capabilities.canTrade(instrument({ tradeEnabled: true })), false);
    assert.equal(capabilities.canTrade(instrument({ validationStatus: 'validated' })), false);
  });

  it('lights up only when the server returns both enabled and validated', () => {
    assert.equal(
      capabilities.canTrade(instrument({ tradeEnabled: true, validationStatus: 'validated', disabledReasons: [] })),
      true
    );
  });
});

describe('decimal estimates (never submitted)', () => {
  it('computes fractional units with BigInt, no floats', () => {
    assert.equal(estimateUnits('10', '98420.15'), '0.0001016');
    assert.equal(estimateUnits('25', '2.50'), '10');
    assert.equal(estimateUnits('10', '0'), null);
    assert.equal(estimateUnits('abc', '2'), null);
  });

  it('validates ticket amounts as USD text', () => {
    assert.equal(isUsdAmountInput('10'), true);
    assert.equal(isUsdAmountInput('10.50'), true);
    assert.equal(isUsdAmountInput('10.505'), false);
    assert.equal(isUsdAmountInput('-5'), false);
    assert.equal(isUsdAmountInput(''), false);
  });
});

describe('disabled reasons copy', () => {
  it('translates known codes and falls back safely', () => {
    const lines = describeDisabledReasons(['OPEN-01_SOURCE_COVERAGE', 'SOME_FUTURE_CODE']);
    assert.match(lines[0]!, /reliable enough price coverage/);
    assert.equal(lines[1], 'Practice trading is not available for this asset yet.');
    assert.deepEqual(describeDisabledReasons([]), ['Practice trading is not available for this asset yet.']);
  });
});

describe('trade error mapping', () => {
  it('maps each server failure to a calm next step', () => {
    const cases: Array<[number, string, RegExp]> = [
      [503, 'LIVE_TRADING_DISABLED', /not switched on yet/],
      [429, 'RATE_LIMITED', /Too many tries/],
      [401, 'AUTH_REQUIRED', /sign-in has run out/],
      [409, 'INSUFFICIENT_CASH', /Not enough practice cash/],
      [409, 'PRICE_STALE', /too old/],
      [503, 'PROVIDER_NOT_CONFIGURED', /taking a breather/],
      [409, 'IDEMPOTENCY_CONFLICT', /already used/]
    ];
    for (const [status, code, pattern] of cases) {
      const mapped = mapTradeError(new TradeApiError(status, code, 'server text'));
      assert.match(mapped.title, pattern);
      assert.ok(mapped.message.length > 0);
    }
    assert.match(mapTradeError(new TypeError('network')).title, /could not reach/);
  });
});

describe('account-scoped portfolio reads', () => {
  it('preserves the portfolio projection and rejects other rounds and malformed amounts', async t => {
    const roundId = crypto.randomUUID();
    const scope = { signal: new AbortController().signal, expire: () => assert.fail('unexpected expiry') };
    const position = { instrumentId: 'bitcoin', units: '0.001', remainingBasisUsd: '40', averageCostUsd: '40000', realizedPnlUsd: '0' };
    const portfolio = {
      contractVersion: '1', roundId, startingCash: '100', cash: '60', status: 'active', paused: false, positions: [position],
      valuation: { status: 'complete', totalValue: '97.25', roundPnlUsd: '-2.75', returnPercent: '-2.75' }
    };
    let response: unknown = portfolio;
    t.mock.method(globalThis, 'fetch', async () => Response.json(response));
    const read = () => fetchServerPortfolio(roundId, scope);
    for (const valid of [portfolio, { ...portfolio, valuation: { status: 'incomplete', totalValue: null, roundPnlUsd: null, returnPercent: null } }]) {
      response = { ...valid, simulated: true };
      assert.deepEqual(await read(), valid);
    }
    for (const patch of [{ roundId: crypto.randomUUID() }, { positions: [{ ...position, units: 0.001 }] },
      { valuation: { ...portfolio.valuation, totalValue: null } }, { cash: 'NaN' }]) {
      response = { ...portfolio, simulated: true, ...patch };
      await assert.rejects(read, { code: 'INVALID_RESPONSE' });
    }
  });
});

describe('review-step maths wording', () => {
  it('states amount, server price and fractional units, labelled practice', () => {
    const line = reviewSentence(
      { instrumentId: 'bitcoin', action: 'buy', amountUsd: '10' },
      'Bitcoin',
      '$98,420.15',
      '0.0001016',
      'BTC'
    );
    assert.match(line, /practice-buy \$10 of Bitcoin at about \$98,420\.15/);
    assert.match(line, /about 0\.0001016 BTC/);
    assert.match(line, /Practice money only/);
  });
});
