import { chartExtrema, hypotheticalPortfolioMove, observedPercentageChange, portfolioMarketMovement } from '../src/study';

const close = (actual: string, expected: string, digits = 12) => expect(Number(actual)).toBeCloseTo(Number(expected), digits);

test('a 10% move in $20 exposure changes a $100 portfolio by $2, not $10', () => {
  const result = hypotheticalPortfolioMove('100', '20', '10');
  expect(result).toMatchObject({ cashUsd: '80', holdingUsd: '22', totalUsd: '102', changeUsd: '2', changePercent: '2' });
  const loss = hypotheticalPortfolioMove('100', '20', '-10');
  expect(loss).toMatchObject({ cashUsd: '80', holdingUsd: '18', totalUsd: '98', changeUsd: '-2', changePercent: '-2' });
});

test('constant actual units keep cash fixed while asset and total changes stay distinct', () => {
  expect(portfolioMarketMovement({ cashUsd: '80', units: '4', firstPriceUsd: '5', laterPriceUsd: '5.5' })).toMatchObject({ firstHoldingUsd: '20', laterHoldingUsd: '22', startTotalUsd: '100', endTotalUsd: '102', assetChangePercent: '10', portfolioChangePercent: '2', portfolioChangeUsd: '2' });
  expect(portfolioMarketMovement({ cashUsd: '80', units: '0.25', firstPriceUsd: '0.04', laterPriceUsd: '0.02' })).toMatchObject({ firstHoldingUsd: '0.01', laterHoldingUsd: '0.005', startTotalUsd: '80.01', endTotalUsd: '80.005' });
});

test('chart extrema compare original decimals and accept every tied point', () => {
  const points = [{ at: '2026-01-01T00:00:00.000Z', price: '0.0000000000000000000000000001' }, { at: '2026-01-02T00:00:00.000Z', price: '0.0000000000000000000000000002' }, { at: '2026-01-03T00:00:00.000Z', price: '0.0000000000000000000000000002' }];
  expect(chartExtrema(points)).toEqual({ high: [1, 2], low: [0] });
  expect(chartExtrema([])).toEqual({ high: [], low: [] });
  expect(observedPercentageChange('100', '110')).toEqual({ absoluteUsd: '10', percent: '10' });
  close(observedPercentageChange('0.04', '0.02').percent, '-50');
});

test('teaching scenarios reject impossible allocations and invalid zero-price comparisons', () => {
  expect(() => hypotheticalPortfolioMove('0', '0', '10')).toThrow();
  expect(() => hypotheticalPortfolioMove('100', '101', '10')).toThrow();
  expect(() => observedPercentageChange('0', '2')).toThrow();
});
