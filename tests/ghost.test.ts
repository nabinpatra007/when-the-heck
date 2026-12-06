import { it, expect } from 'vitest';
import { adjacentError, ghostAnswer, type Ghost } from '../server/src/ghost';
import type { EventRecord } from '../shared/game';
const cards = [1950, 1980, 1982, 2000].map(
  (year, i) =>
    ({
      id: String(i),
      bankId: String(i),
      year,
      difficulty: 'medium',
    }) as EventRecord & { bankId: string },
);
it('swaps adjacent events and favors the closest gap', () => {
  const errors = Array.from({ length: 400 }, () => adjacentError(cards));
  expect(
    errors.every((e) => ['1023', '0213', '0132'].includes(e.join(''))),
  ).toBe(true);
  expect(errors.filter((e) => e.join('') === '0213').length).toBeGreaterThan(
    225,
  );
});
it('generates jittered, bounded times and occasional absences', () => {
  const ghost: Ghost = { name: 'test', tier: 2, samples: [[], [], [], [], []] };
  const plans = Array.from({ length: 600 }, () => ghostAnswer(ghost, 4, cards));
  expect(plans.some((p) => !p)).toBe(true);
  expect(plans.every((p) => !p || (p.ms > 0 && p.ms <= 38000))).toBe(true);
  expect(new Set(plans.map((p) => p?.ms)).size).toBeGreaterThan(250);
});
