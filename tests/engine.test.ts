import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { score, draw, champion, botPlan } from '../server/src/engine';
import type { EventRecord, RoundResult } from '../shared/game';
const bank: EventRecord[] = JSON.parse(
  readFileSync('server/data/events.json', 'utf8'),
);
const cards = draw(bank, new Set(), 1),
  ids = [...cards].sort((a, b) => a.year - b.year).map((c) => c.id),
  wrong = [...ids].reverse();
function grade(t1: number | null, t2: number | null, round = 1, order = ids) {
  const entries = new Map();
  if (t1 !== null) entries.set('a', { ids: order, time: t1 });
  if (t2 !== null) entries.set('b', { ids, time: t2 });
  return score(['a', 'b'], entries, cards, round);
}
describe('official scoring', () => {
  it.each([
    [4000, 4100, 10],
    [4000, 4101, 9],
    [4000, 5000, 9],
    [4000, 7000, 7],
    [4000, 9000, 5],
    [2000, 12000, 1],
  ])('times %i and %i give second %i', (a, b, p) =>
    expect(grade(a, b).map((x) => x.points)).toEqual([10, p]),
  );
  it('doubles both awards in round five', () =>
    expect(grade(4000, 7000, 5).map((x) => x.points)).toEqual([20, 14]));
  it('handles reversed finish order', () =>
    expect(grade(6000, 4000).map((x) => x.points)).toEqual([8, 10]));
  it('gives no credit for incorrect, partial and absent answers', () => {
    for (const order of [wrong, ids.slice(1)])
      expect(grade(1000, 8000, 1, order).map((x) => x.points)).toEqual([0, 10]);
    expect(grade(null, null).map((x) => x.points)).toEqual([0, 0]);
  });
  it('breaks ties by correct rounds then time then draw', () => {
    const h = (points: number[], correct: boolean[], time: number[]) =>
      ({
        round: 1,
        fact: '',
        cards: [],
        source: '',
        results: ['a', 'b'].map((id, i) => ({
          id,
          points: points[i],
          correct: correct[i],
          time: time[i],
          order: [],
        })),
      }) as RoundResult;
    expect(champion(['a', 'b'], [h([2, 2], [true, false], [40, 0])])).toBe('a');
    expect(champion(['a', 'b'], [h([2, 2], [true, true], [60, 40])])).toBe('b');
    expect(champion(['a', 'b'], [h([2, 2], [true, true], [40, 40])])).toBe(
      null,
    );
  });
});
it('draws 20 unique verified events, gives each hand distinct years and fresh public IDs', () => {
  const used = new Set<string>(),
    pool = [...bank, { ...bank[0], id: 'fake', verificationStatus: 'pending' }];
  for (let r = 1; r <= 5; r++) {
    const hand = draw(pool, used, r);
    expect(new Set(hand.map((c) => c.year)).size).toBe(4);
    expect(hand.map((x) => x.year)).not.toEqual(
      hand.map((x) => x.year).sort((a, b) => a - b),
    );
    expect(hand.every((c) => !used.has(c.id))).toBe(true);
  }
  expect(used.size).toBe(20);
  expect(used.has('fake')).toBe(false);
});
it('bot levels have human-scale delays and both correct and incorrect responses', () => {
  for (const level of ['easy', 'medium', 'hard'] as const) {
    const plans = Array.from({ length: 500 }, () => botPlan(level, cards));
    expect(plans.every((p) => p.delay >= 2300 && p.delay <= 14000)).toBe(true);
    const hits = plans.filter((p) => p.ids.join() === ids.join()).length;
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThan(plans.length);
  }
});
