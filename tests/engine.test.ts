import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { score, draw, champion, duelSpeedBonusMax } from '../server/src/engine';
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
    [4000, 4000, 13],
    [4000, 4100, 13],
    [4000, 4101, 12],
    [4000, 5000, 12],
    [4000, 5001, 11],
    [4000, 6001, 10],
    [4000, 39000, 10],
  ])('times %i and %i give second %i', (a, b, p) =>
    expect(grade(a, b).map((x) => x.points)).toEqual([13, p]),
  );
  it('gives the full base to a slow correct player in every round; caps a match at 78', () => {
    let best = 0;
    for (const r of [1, 2, 3, 4, 5]) {
      const [first, late] = grade(10, 39999, r);
      expect(late.points).toBe(r === 5 ? 20 : 10);
      expect(late.speedBonus).toBe(0);
      expect(first.speedBonus).toBe(r === 5 ? 6 : 3);
      best += first.points;
    }
    expect(best).toBe(78);
    expect(grade(null, 39999)[1].points).toBe(13);
  });
  it('handles reversed finish order', () =>
    expect(grade(6000, 4000).map((x) => x.points)).toEqual([11, 13]));
  it.each([
    [1, [ids[0], ids[2], ids[3], ids[1]]],
    [2, [ids[1], ids[0], ids[2], ids[3]]],
  ] as const)('awards %i partial points regardless of lock time', (matches, order) => {
    for (const round of [1, 2, 3, 4, 5]) {
      const multiplier = round === 5 ? 2 : 1;
      for (const time of [100, 8000, 39999]) {
        const [partial, perfect] = grade(time, 8000, round, [...order]);
        expect(partial.points).toBe(matches * multiplier);
        expect(partial.correct).toBe(false);
        expect(partial.speedBonus).toBeUndefined();
        expect(perfect.points).toBe(13 * multiplier);
      }
    }
  });
  it('gives zero for zero matches, incomplete orders, and absent submissions', () => {
    for (const order of [wrong, ids.slice(0, 2)])
      expect(grade(1000, 8000, 1, order).map((x) => x.points)).toEqual([0, 13]);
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
    // Equal scores: two slow correct rounds beat one fast, doubled final.
    const history = [
      h([13, 0], [true, false], [39000, 0]),
      h([13, 0], [true, false], [38000, 0]),
      h([0, 26], [false, true], [0, 1000]),
    ];
    expect(champion(['a', 'b'], history)).toBe('a');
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
it('bounds the configurable speed award, including a zero-bonus duel', () => {
  for (const max of [0, 1, 3, 7]) {
    for (const delay of [0, 100, 101, 999, 1000, 1001, 20000, 39000]) {
      const entries = new Map([
        ['a', { ids, time: 200 }],
        ['b', { ids, time: 200 + delay }],
      ]);
      const [first, other] = score(
        ['a', 'b'],
        entries,
        cards,
        1,
        false,
        40000,
        duelSpeedBonusMax(String(max)),
      );
      expect(first.speedBonus).toBe(max);
      expect(other.speedBonus).toBe(
        delay <= 100 ? max : Math.max(0, max - Math.ceil(delay / 1000)),
      );
      expect(other.points).toBe(10 + other.speedBonus!);
    }
  }
  for (const bad of ['', '-1', '3.5', 'NaN', 'Infinity', '9007199254740991'])
    expect(() => duelSpeedBonusMax(bad)).toThrow();
});
