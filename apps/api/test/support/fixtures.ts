import type { InstrumentId, ReferenceSnapshot, SnapshotSet } from '@fledge/contracts';
import { SimulationError } from '@fledge/simulation-core';
import { Clock, TradingRuntime } from '../../src/modules/trading/runtime';
import { TEST_ONLY_FIXTURE_POLICY } from '../../../../packages/simulation-core/test/fixture-policy';
import { fixtureSnapshot, FIXTURE_NOW } from '../../../../packages/simulation-core/test/fixtures';

export { trade, fixtureSnapshot, FIXTURE_NOW } from '../../../../packages/simulation-core/test/fixtures';
export { TEST_ONLY_FIXTURE_POLICY } from '../../../../packages/simulation-core/test/fixture-policy';

export class FixtureClock extends Clock {
  millis = FIXTURE_NOW;
  override now() { return new Date(this.millis); }
}
export class FixtureRuntime extends TradingRuntime {
  data: SnapshotSet = {};
  disabled = new Set<InstrumentId>();
  fetchCount = 0;
  beforeFetch?: () => Promise<void>;
  override policy() { return TEST_ONLY_FIXTURE_POLICY; }
  setPrice(id: InstrumentId, price: string, at = FIXTURE_NOW) { this.data[id] = fixtureSnapshot(id, price, at); }
  override async fetchSnapshots(ids: InstrumentId[]) {
    this.fetchCount++;
    if (this.beforeFetch) await this.beforeFetch();
    const result: SnapshotSet = {};
    for (const id of ids) if (this.data[id]) result[id] = structuredClone(this.data[id]);
    return result;
  }
  override assertInstrument(snapshot: ReferenceSnapshot) {
    if (this.disabled.has(snapshot.instrumentId) || snapshot.sourceKind !== 'fixture' || snapshot.unitBasisVersion !== 'TEST-ONLY:units-v1') throw new SimulationError('SOURCE_NOT_VALIDATED', 'Fixture source/unit is disabled.');
  }
}
