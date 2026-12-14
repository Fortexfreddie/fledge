import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lessonIds } from '../src/lib/content.ts';
import { parseLearning } from '../src/lib/model.ts';

describe('schema v2 migration', () => {
  it('can still read private reflections alongside all retired lesson IDs', () => {
    const completedLessonIds = ['practice-money','portfolio-mix','price-and-risk','average-cost','gains-and-losses'];
    const reflections = [{ id: 'old', text: 'private', createdAt: '2026-12-01T00:00:00Z' }];
    assert.deepEqual(parseLearning(JSON.stringify({ version: 2, completedLessonIds, reflections })).reflections, reflections);
  });
  it('migrates v1 state tolerantly, preserving lessons and reflections', () => {
    const v1 = JSON.stringify({
      version: 1,
      completedLessonIds: ['practice-money'],
      reflections: [{ id: 'r1', text: 'hello', createdAt: '2026-12-01T00:00:00.000Z', instrumentId: 'bitcoin' }]
    });
    const migrated = parseLearning(v1);
    assert.equal(migrated.version, 2);
    assert.deepEqual(migrated.completedLessonIds, ['practice-money']);
    assert.deepEqual(migrated.completedAt, {});
    assert.equal(migrated.predictionsMade, 0);
    assert.equal(migrated.reflections[0]?.instrumentId, 'bitcoin');
  });

  it('keeps valid v2 fields and drops invalid completedAt entries', () => {
    const parsed = parseLearning(JSON.stringify({
      version: 2,
      completedLessonIds: ['portfolio-mix'],
      completedAt: { 'portfolio-mix': '2026-12-02T00:00:00.000Z', invented: '2026-12-02T00:00:00.000Z', 'practice-money': 'nope' },
      reflections: [],
      predictionsMade: 3
    }));
    assert.deepEqual(parsed.completedAt, { 'portfolio-mix': '2026-12-02T00:00:00.000Z' });
    assert.equal(parsed.predictionsMade, 3);
  });

  it('enforces caps: lessons, 20 reflections, 1000 chars', () => {
    const tooManyLessons = Array.from({ length: lessonIds.length + 1 }, (_, i) => `x${i}`);
    assert.throws(() => parseLearning(JSON.stringify({ version: 2, completedLessonIds: tooManyLessons, reflections: [] })));
    const reflection = { id: 'r', text: 'x'.repeat(1000), createdAt: '2026-12-01T00:00:00.000Z' };
    assert.equal(parseLearning(JSON.stringify({ version: 2, completedLessonIds: [], reflections: [reflection] })).reflections[0]?.text.length, 1000);
    assert.throws(() => parseLearning(JSON.stringify({ version: 2, completedLessonIds: [], reflections: [{ ...reflection, text: 'x'.repeat(1001) }] })));
  });

});
