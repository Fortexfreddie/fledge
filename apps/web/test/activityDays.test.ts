import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activityDayKeys, currentWeekDayKeys, localDayKey } from '../src/lib/activityDays.ts';

/**
 * Phase B1: one rule — a day is the user's LOCAL calendar day.
 * Run under TZ=Pacific/Kiritimati, TZ=Etc/GMT+12, TZ=Africa/Lagos and
 * America/New_York (DST) to verify. Dates are built from local components,
 * so expectations hold in every timezone by construction.
 */
describe('local day keys', () => {
  it('maps 23:30 local to that local date, never the UTC date', () => {
    const late = new Date(2026, 5, 15, 23, 30);
    assert.equal(localDayKey(late.toISOString()), '2026-06-15');
  });

  it('maps 00:30 local to that local date', () => {
    const early = new Date(2026, 5, 15, 0, 30);
    assert.equal(localDayKey(early.toISOString()), '2026-06-15');
  });

  it('keeps America/New_York DST spring-forward day as one local day', () => {
    const before = new Date(2026, 2, 8, 1, 30);
    const after = new Date(2026, 2, 8, 3, 30);
    assert.equal(localDayKey(before.toISOString()), '2026-03-08');
    assert.equal(localDayKey(after.toISOString()), '2026-03-08');
    const week = currentWeekDayKeys(new Date(2026, 2, 8, 12, 0));
    assert.equal(week.length, 7);
    assert.equal(new Set(week).size, 7);
    assert.ok(week.includes('2026-03-08'));
  });

  it('applies the same rule to completions and reflections', () => {
    const keys = activityDayKeys({
      completedAt: { 'practice-money': new Date(2026, 0, 2, 23, 30).toISOString() },
      reflections: [{ createdAt: new Date(2026, 0, 3, 0, 30).toISOString() }]
    });
    assert.deepEqual([...keys].sort(), ['2026-01-02', '2026-01-03']);
  });

  it('returns null for unparseable timestamps', () => {
    assert.equal(localDayKey('not-a-date'), null);
  });
});
