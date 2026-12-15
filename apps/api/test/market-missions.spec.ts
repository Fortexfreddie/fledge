import type { ReplayHistory } from '@fledge/contracts';
import { comparePools, dailyPair, MarketMissions } from '../src/modules/learning/market-missions';
import { catalog, checkChoice, getLearningCourse, guestCheck, missionActivity, notebookItem, recallActivity } from '../src/modules/learning/content';
import type { LabService } from '../src/modules/replay/lab.service';

const now = Date.parse('2026-12-07T01:00:00Z');
const examples = comparePools().examples;
function histories(): ReplayHistory[] {
  return examples.map(({ instrument, opening, comparison, retrievedAt }) => ({ instrument, retrievedAt,
    observations: structuredClone([opening, comparison]) } as ReplayHistory));
}

describe('recorded market decision', () => {
  test('an opening comparison has no verdict, and the same purchase has two different outcomes', () => {
    expect(examples.map(e => e.decision)).toEqual([null, null]);
    const { examples: [ray, jup] } = comparePools('3');
    expect(ray.before).toMatchObject({ cashUsd: '80', holdingValueUsd: '23.3113693675248986359826289375' });
    expect(jup.before).toMatchObject({ cashUsd: '80', holdingValueUsd: '21.93428932633487478852253498' });
    expect(ray.decision).toMatchObject({ maxAllowedBuyUsd: '2.51', purchase: { allowed: false, reason: 'MAX_ALLOCATION', after: { allocationPercent: expect.stringMatching(/^25\.46802/) } } });
    expect(jup.decision).toMatchObject({ maxAllowedBuyUsd: '3.54', purchase: { allowed: true, after: { allocationPercent: expect.stringMatching(/^24\.46114/) } } });
    expect(ray.instrument.source.pool).not.toEqual(jup.instrument.source.pool);
    const q = missionActivity('three-dollars').questions[0]!.question;
    const id = q.choices.find(c => c.text === 'JUP only')!.id;
    expect(guestCheck('two-pools-v1', 'three-dollars', q.id, id)).toMatchObject({ correct: true, xpAwarded: 0, persistent: false });
    expect(() => guestCheck('money-v1', 'three-dollars', q.id, id)).toThrow();
  });
  test.each([['2.51',true,true],['2.52',false,true],['3.54',false,true],['3.55',false,false],['80.01',false,false]] as const)('cent and cash boundary %s', (amount, ray, jup) => {
    const evaluated = comparePools(amount).examples.map(e => e.decision!.purchase);
    expect(evaluated.map(p => p.allowed)).toEqual([ray,jup]);
    if (amount === '80.01') expect(evaluated.every(p => p.after === null && p.reason === 'INSUFFICIENT_CASH')).toBe(true);
  });
});

describe('daily market observations', () => {
  test('keeps a ticket stable, shares upstream work, expires without silent regrading', async () => {
    let time = now;
    const rows = histories();
    const history = jest.fn(async (id: string) => rows.find(row => row.instrument.id === id));
    const service = new MarketMissions({ history } as unknown as LabService, { now: () => new Date(time) });
    const [a, b] = await Promise.all([service.open(), service.open()]);
    expect(a).toEqual(b);
    expect(history).toHaveBeenCalledTimes(2);
    rows[0]!.observations[1]!.priceUsd = '1';
    expect(service.grade(a.ticket, a.choices[0]!.id)).toMatchObject({ correct: true, persistent: false });
    expect(() => service.grade(a.ticket, 'unknown')).toThrow();
    time += 86400000;
    expect(() => service.grade(a.ticket, a.choices[0]!.id)).toThrow(expect.objectContaining({ code: 'MISSION_EXPIRED' }));
  });
  test('missing endpoints, mismatched intervals and duplicates are not comparisons', () => {
    const rows = histories();
    expect(() => dailyPair(now, [rows[0]!, rows[0]!])).toThrow();
    expect(() => dailyPair(now + 86400000, rows)).toThrow();
    rows[0]!.observations[1]!.completed = null;
    expect(() => dailyPair(now, rows)).toThrow();
  });
  test('absolute movement includes declines and ties, without selecting by direction', () => {
    const rows = histories();
    for (const row of rows) for (const point of row.observations) point.priceUsd = '2';
    const flat = dailyPair(now, rows);
    expect(flat.correct).toBe(flat.question.choices[2]!.id);
    rows[1]!.observations[1]!.priceUsd = '1';
    const fall = dailyPair(now, rows);
    expect(fall.correct).toBe(fall.question.choices[1]!.id);
    expect(fall.explanation).toContain('fell by 50%');
  });
  test('an outage is explicit, with a shared cooldown', async () => {
    const history = jest.fn(async () => { throw new Error('outage'); });
    const service = new MarketMissions({ history } as unknown as LabService, { now: () => new Date(now) });
    for (let i = 0; i < 3; i++) await expect(service.open()).rejects.toMatchObject({ code: 'MISSION_UNAVAILABLE' });
    expect(history).toHaveBeenCalledTimes(2);
  });
});

test('catalog versions, IDs, formats, answer distribution and archived notes', () => {
  const positions = new Set<number>();
  const items = new Set<string>();
  const quick: string[] = [];
  for (const entry of catalog.courses) {
    const course = getLearningCourse(entry.contentVersion);
    expect(JSON.stringify(course)).not.toMatch(/correctChoiceId|"hint"|"feedback"|[Dd]rafted by agent|Highlight the two/);
    for (const m of course.missions) {
      const q = recallActivity(m.id, 'quick').questions[0]!;
      quick.push(q.question.choices.find(c => c.id === q.correctChoiceId)!.text);
      for (const card of m.cards) {
        expect(items.has(card.id)).toBe(false);
        items.add(card.id);
        const a = missionActivity(m.id).questions.find(a => a.question.id === card.question.id)!;
        expect(a.question).toEqual(card.question);
        if (card.question.kind === 'single-choice') {
          expect(card.question.choices.every(c => /^option-\d+$/.test(c.id))).toBe(true);
          positions.add(card.question.choices.findIndex(c => c.id === a.correctChoiceId));
        } else {
          expect(checkChoice(a, a.correctChoiceId + '.00').correct).toBe(true);
          expect(() => checkChoice(a, '1e2')).toThrow();
        }
      }
    }
  }
  expect(positions.size).toBeGreaterThan(2);
  expect(quick.some(text => text.startsWith('Yes'))).toBe(true);
  expect(quick.some(text => text.startsWith('No'))).toBe(true);
  expect(notebookItem('paper-arrives','crypto-history-v1').missionId).toBe('satoshi');
});
