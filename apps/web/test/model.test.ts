import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assets } from '../src/lib/content.ts';
import { emptyLearning, filterAssets, formatUsd, loadLearning, parseLearning, saveLearning } from '../src/lib/model.ts';

describe('device learning storage', () => {
  const saved = {
    version: 2 as const,
    completedLessonIds: ['practice-money'],
    completedAt: { 'practice-money': '2026-12-07T12:00:00.000Z' },
    reflections: [{ id: 'reflection-1', text: 'What does this asset represent?', createdAt: '2026-12-07T12:00:00.000Z' }],
    predictionsMade: 0
  };

  it('starts a guest with no invented progress or reflections', () => {
    assert.deepEqual(parseLearning(null), emptyLearning());
  });

  it('round-trips completed lessons and private reflections', () => {
    let stored = '';
    assert.equal(saveLearning(saved, serialized => { stored = serialized; }), true);
    assert.deepEqual(parseLearning(stored), saved);
  });

  it('rejects malformed JSON, unsupported versions, and unknown lesson IDs', () => {
    for (const value of ['{bad', 'null', '[]', '{}', JSON.stringify({ ...saved, version: 3 }), JSON.stringify({ ...saved, completedLessonIds: ['invented'] })]) {
      assert.throws(() => parseLearning(value));
    }
  });

  it('rejects duplicated learning records and invalid or oversized reflections', () => {
    const variants = [
      { ...saved, completedLessonIds: ['practice-money', 'practice-money'] },
      { ...saved, reflections: [saved.reflections[0], saved.reflections[0]] },
      { ...saved, reflections: [{ ...saved.reflections[0], createdAt: 'not-a-date' }] },
      { ...saved, reflections: [{ ...saved.reflections[0], text: ' '.repeat(10) }] },
      { ...saved, reflections: [{ ...saved.reflections[0], text: 'x'.repeat(1001) }] },
      { ...saved, reflections: Array.from({ length: 21 }, (_, index) => ({ ...saved.reflections[0], id: `reflection-${index}` })) }
    ];
    for (const value of variants) assert.throws(() => parseLearning(JSON.stringify(value)));
  });

  it('recovers safely from blocked storage and reports the issue without writing', () => {
    const loaded = loadLearning(() => { throw new Error('Storage blocked'); });
    assert.deepEqual(loaded.state, emptyLearning());
    assert.match(loaded.issue, /could not be loaded/);
    assert.match(loadLearning(() => '{broken').issue, /No stored data has been changed/);
  });

  it('does not report a successful save when the browser rejects a write', () => {
    assert.equal(saveLearning(saved, () => { throw new Error('Quota exceeded'); }), false);
    assert.deepEqual(saved.completedLessonIds, ['practice-money']);
  });
});

describe('example currency presentation', () => {
  it('preserves exact decimal strings without floating point conversion', () => {
    assert.equal(formatUsd('100'), '$100.00');
    assert.equal(formatUsd('0.8'), '$0.80');
    assert.equal(formatUsd('64123.50'), '$64,123.50');
    assert.equal(formatUsd('999999999999999999.99'), '$999,999,999,999,999,999.99');
  });

  it('shows missing or unsupported values as unavailable instead of zero or rounding', () => {
    for (const value of [null, '', 'Infinity', '1e2', '1.001', '-1', ' 1.00']) {
      assert.equal(formatUsd(value), 'Unavailable');
    }
    assert.equal(formatUsd('0'), '$0.00');
  });
});

describe('asset discovery', () => {
  it('matches names and symbols, ignoring letter case and surrounding spaces', () => {
    assert.deepEqual(filterAssets(assets, '  bTc  ', 'all').map(asset => asset.id), ['bitcoin']);
    assert.deepEqual(filterAssets(assets, 'tesla', 'all').map(asset => asset.id), ['tesla-xstock']);
  });

  it('combines the search with the selected group and does not mutate the catalog', () => {
    assert.equal(filterAssets(assets, '', 'equity').length, 3);
    assert.equal(filterAssets(assets, 'bitcoin', 'equity').length, 0);
    assert.equal(filterAssets(assets, '', 'all').length, 8);
    assert.equal(assets[0]?.id, 'tesla-xstock');
  });
});
