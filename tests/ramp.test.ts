import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { topics } from '../shared/topics';
import { topicPool } from '../server/src/topics';
import { draw } from '../server/src/engine';
const bank = JSON.parse(
  readFileSync(
    process.env.EVENTS_PATH || '.local-data/test-events.json',
    'utf8',
  ),
);
for (const pack of ['india', 'world'] as const)
  for (const topic of topics)
    it(
      'tightens the average span over 200 runs in ' + pack + ' ' + topic,
      () => {
        const pool = topicPool(bank, pack, topic);
        const totals = [0, 0, 0, 0, 0];
        let seed = 42;
        const below = (n: number) => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return Math.floor((seed / 4294967296) * n);
        };
        for (let run = 0; run < 200; run++) {
          const used = new Set<string>();
          for (let round = 1; round <= 5; round++) {
            const requested = [4, 4, 4, 2, 1][round - 1];
            const available = [
              ...new Set(
                pool.filter((c) => !used.has(c.id)).map((c) => c.year),
              ),
            ].sort((a, b) => a - b);
            let last = -Infinity,
              count = 0;
            for (const year of available)
              if (year - last >= requested) {
                count++;
                last = year;
              }
            const hand = draw(pool, used, round, new Set(), below);
            const years = hand.map((c) => c.year).sort((a, b) => a - b);
            if (
              count >= 4 &&
              years.some((y, i) => i > 0 && y - years[i - 1] < requested)
            )
              throw Error('Unexpected year gap');
            totals[round - 1] += Math.max(...years) - Math.min(...years);
          }
        }
        expect(totals[0]).toBeGreaterThan(totals[4]);
      },
    );
it('relaxes the minimum gap only as far as necessary in a tiny pool', () => {
  const four = [1900, 1902, 1904, 1906].map((year, i) => ({
    ...bank[i],
    year,
  }));
  expect(
    draw(four, new Set(), 1)
      .map((c) => c.year)
      .sort(),
  ).toEqual([1900, 1902, 1904, 1906]);
});
