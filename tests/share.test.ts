import { expect, it } from 'vitest';
import { resultCard } from '../client/src/share';
import type { Snapshot } from '../shared/game';
it('shares the daily number and match counts without titles, years or join parameters', () => {
  const cards = [1, 2, 3, 4].map((id) => ({
    id: String(id),
    title: 'Secret event',
    year: 1969,
  }));
  const s = {
    dailyNumber: 123,
    you: 'a',
    players: [{ id: 'a', score: 2 }],
    solo: true,
    history: [
      { round: 1, cards, results: [{ id: 'a', order: ['1', '2', '4', '3'] }] },
    ],
  } as unknown as Snapshot;
  const card = resultCard(s, 3, 'https://whentheheck.online/?room=SECRET');
  expect(card).toContain('#123');
  expect(card).toContain('🟩🟩⬜⬜');
  expect(card).toContain('3-day streak');
  expect(card).not.toMatch(/Secret|1969|room=/i);
});
