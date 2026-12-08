import { Injectable } from '@nestjs/common';
import type { InstrumentId, ReferenceSnapshot, SnapshotSet } from '@fledge/contracts';
import type { ExecutionPolicy } from '@fledge/simulation-core';
import { ApiError } from '../../platform/errors';

@Injectable()
export class Clock { now(): Date { return new Date(); } }

/** Approved live execution policies are still unresolved. A test bootstrap
 * replaces this entire provider with fixture data/policies. No environment
 * variable or authentication/CoinGecko credential approves/enables those policies.
 * CoinGecko's public data service is intentionally not wired to trading.
 */
@Injectable()
export class TradingRuntime {
  policy(): ExecutionPolicy { throw new ApiError(503, 'LIVE_TRADING_DISABLED', 'Identity, source/unit, freshness, and numeric policies must be approved before live-reference simulation is enabled.'); }
  async fetchSnapshots(_ids: InstrumentId[]): Promise<SnapshotSet> { this.policy(); return {}; }
  assertInstrument(_snapshot: ReferenceSnapshot): void { this.policy(); }
}
