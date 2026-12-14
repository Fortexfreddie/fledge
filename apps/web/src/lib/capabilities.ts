import type { CatalogInstrument, PriceResponse } from './market.ts';
import { practicePolicy, snapshotEligibility } from '@fledge/simulation-core';

export const capabilities = {
  canTrade(item: CatalogInstrument) {
    return item.tradeEnabled && item.valuationEnabled && item.validationStatus === 'validated' && !item.disabledReasons.length;
  },
  canReview(item: CatalogInstrument, quote: PriceResponse | null) {
    return this.canTrade(item) && !!quote?.tradeEnabled && quote.snapshot.instrumentId === item.id &&
      !snapshotEligibility(quote.snapshot, Date.now(), practicePolicy);
  }
};
