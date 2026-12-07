import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { score, draw, champion } from '../server/src/engine';
import type { EventRecord, RoundResult } from '../shared/game';
const bank: EventRecord[] = JSON.parse(
  readFileSync(
    process.env.EVENTS_PATH || '.local-data/test-events.json',
    'utf8',
  ),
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
it('counts correct solo matches equally across all five rounds', () => {
  for (const round of [1, 5]) {
    const entry = { ids: [ids[1], ids[0], ids[2], ids[3]], time: 12000 };
    expect(
      score(['a'], new Map([['a', entry]]), cards, round, true)[0].points,
    ).toBe(2);
    expect(score(['a'], new Map(), cards, round, true)[0].points).toBe(0);
  }
});

it('avoids the last forty cards across twenty games and falls back in a small pool', () => {
  const recent: string[] = [];
  for (let game = 0; game < 20; game++) {
    const used = new Set<string>();
    for (let r = 1; r <= 5; r++) {
      const hand = draw(bank, used, r, new Set(recent.slice(-40)));
      expect(hand.every((c) => !recent.slice(-40).includes(c.bankId))).toBe(
        true,
      );
      recent.push(...hand.map((c) => c.bankId));
    }
  }
  expect(draw(bank, new Set(), 1, new Set(bank.map((c) => c.id)))).toHaveLength(
    4,
  );
});
it('rates time remaining only on perfect solo rounds', () => {
  for (const [time, rating] of [
    [0, 100],
    [10000, 75],
    [40000, 0],
  ]) {
    const entry = score(
      ['a'],
      new Map([['a', { ids, time }]]),
      cards,
      1,
      true,
    )[0];
    expect(entry.points).toBe(4);
    expect(entry.speedRating).toBe(rating);
  }
  expect(
    score(['a'], new Map(), cards, 1, true)[0].speedRating,
  ).toBeUndefined();
});
it('favors recognizable statements early', () => {
  let early = 0,
    late = 0;
  for (let i = 0; i < 200; i++) {
    early += draw(bank, new Set(), 1).reduce((n, c) => n + c.familiarity, 0);
    late += draw(bank, new Set(), 5).reduce((n, c) => n + c.familiarity, 0);
  }
  expect(early).toBeGreaterThan(late);
});
it('keeps ten base points in the optional speed bonus curve and doubles the final', () => {
  for (const [delay, round, expected] of [
    [0, 1, 14],
    [100, 1, 14],
    [101, 1, 13],
    [4000, 1, 10],
    [20000, 5, 20],
  ]) {
    const entries = new Map([
      ['a', { ids, time: 100 }],
      ['b', { ids, time: 100 + delay }],
    ]);
    expect(
      score(['a', 'b'], entries, cards, round, false, 40000, 'speed_bonus').map(
        (r) => r.points,
      ),
    ).toEqual([round === 5 ? 28 : 14, expected]);
  }
});
