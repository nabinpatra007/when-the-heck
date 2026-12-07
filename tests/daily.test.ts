import { it, expect } from 'vitest';
import { challengeDay, dailyDeal } from '../server/src/daily';
import { readFileSync } from 'node:fs';
it('uses the same cards in the same order until UTC midnight', () => {
  const now = Date.UTC(2026, 1, 1, 23, 59, 59, 999),
    day = challengeDay(now);
  const bank = JSON.parse(
    readFileSync(
      process.env.EVENTS_PATH || '.local-data/test-events.json',
      'utf8',
    ),
  );
  const ids = (d: number) =>
    dailyDeal(d, bank, null).map((h) => h.map((c) => c.bankId));
  expect(ids(day)).toEqual(ids(challengeDay(now - 1000)));
  expect(challengeDay(now + 1)).toBe(day + 1);
  expect(ids(day + 1)).not.toEqual(ids(day));
});
