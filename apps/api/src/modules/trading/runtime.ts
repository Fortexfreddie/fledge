import { Injectable, Optional } from '@nestjs/common';
import type { InstrumentId, ReferenceSnapshot, SnapshotSet } from '@fledge/contracts';
import { matchesPracticeSource, practicePolicy, SimulationError, type ExecutionPolicy } from '@fledge/simulation-core';
import type { Transaction } from '../../platform/database';
import { MarketService } from '../market/market.service';
import { ApiError } from '../../platform/errors';

@Injectable()
export class Clock { now(): Date { return new Date(); } }

@Injectable()
export class TradingRuntime {
  constructor(@Optional() private readonly market?: MarketService) {}
  policy(): ExecutionPolicy {
    if (!this.market?.configured) throw new ApiError(503, 'LIVE_TRADING_DISABLED', 'Current practice sources are not configured.');
    return practicePolicy;
  }
  async fetchSnapshots(ids: InstrumentId[]): Promise<SnapshotSet> {
    this.policy();
    return ids.length ? this.market!.quotes(ids) : {};
  }
  assertInstrument(snapshot: ReferenceSnapshot): void {
    this.policy();
    if (!matchesPracticeSource(snapshot)) throw new SimulationError('SOURCE_NOT_VALIDATED', 'This source or unit is unavailable.');
  }
  // Under the writer lock only read local registration rows. Revocation of a
  // holding makes its mark missing; revocation of the target prevents a fill.
  async recheck(data: SnapshotSet, tx?: Transaction, target?: InstrumentId) {
    const registry = this.market ? await this.market.registration(tx) : null;
    if (target && registry && !registry.some(c => c.id === target && c.tradeEnabled)) throw new SimulationError('SOURCE_NOT_VALIDATED', 'Practice is unavailable for this asset.');
    const accepted: SnapshotSet = {};
    for (const id of Object.keys(data) as InstrumentId[]) {
      const s = data[id];
      if (!s || s.instrumentId !== id || (registry && !registry.some(c => c.id === id && c.valuationEnabled))) continue;
      try { this.assertInstrument(s); accepted[id] = s; }
      catch (e) { if (!(e instanceof SimulationError) || id === target) throw e; }
    }
    return accepted;
  }
}
