import { Injectable } from '@nestjs/common';
import { attribution, instrumentId, type InstrumentId } from '@fledge/contracts';
import { AppConfig } from '../../platform/config';
import { BoundedCache } from './cache';
import { CoinReferenceAdapter, SolanaTokenAdapter } from './adapters';
import { ProviderClient } from './provider-client';
import { candidates, catalog, disabledReasons } from './registry';

@Injectable()
export class MarketService {
  private readonly cache = new BoundedCache();
  private readonly coin: CoinReferenceAdapter;
  private readonly token: SolanaTokenAdapter;
  constructor(config: AppConfig) {
    const client = new ProviderClient({ key: config.value.COINGECKO_PRO_API_KEY });
    this.coin = new CoinReferenceAdapter(client); this.token = new SolanaTokenAdapter(client);
  }
  catalog() { return { contractVersion: '1', instruments: catalog(), attribution }; }
  private candidate(id: string) {
    const parsed: InstrumentId = instrumentId.parse(id);
    const candidate = candidates.find((v) => v.id === parsed);
    if (!candidate) throw new Error('Registry invariant');
    return candidate;
  }
  async price(id: string) {
    const candidate = this.candidate(id);
    const snapshot = await this.cache.get(`${id}:${candidate.sourcePattern}:${candidate.unitBasis}:USD:price`, () => (candidate.sourcePattern === 'coin-reference' ? this.coin : this.token).price(candidate));
    return { contractVersion: '1', snapshot, tradeEnabled: false, disabledReasons, attribution };
  }
  async history(id: string) {
    const candidate = this.candidate(id);
    const history = await this.cache.get(`${id}:${candidate.sourcePattern}:${candidate.unitBasis}:USD:history`, () => (candidate.sourcePattern === 'coin-reference' ? this.coin : this.token).history(candidate));
    return { contractVersion: '1', history, tradeEnabled: false, disabledReasons, attribution };
  }
}
