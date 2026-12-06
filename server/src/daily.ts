import { draw } from './engine';
import type { EventRecord, Pack } from '../../shared/game';
import type { Accounts } from './accounts';
const epoch = Date.UTC(2025, 0, 1);
export const challengeDay = (now = Date.now()) =>
  1 + Math.floor((now - epoch) / 86400000);
export const dailyPack = (day: number): Pack => (day % 2 ? 'india' : 'world');
export function dailyDeal(
  day: number,
  pool: EventRecord[],
  store: Accounts | null,
) {
  const existing = store?.db
    .prepare('SELECT deal FROM daily_deals WHERE day=?')
    .get(day);
  if (existing)
    return JSON.parse(String(existing.deal)) as ReturnType<typeof draw>[];
  let state = day >>> 0;
  function below(n: number) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }
  const used = new Set<string>(),
    sorted = [...pool].sort((a, b) => (a.id < b.id ? -1 : 1));
  const hands = Array.from({ length: 5 }, (_, i) =>
    draw(sorted, used, i + 1, new Set(), below),
  );
  store?.db
    .prepare('INSERT INTO daily_deals VALUES(?,?)')
    .run(day, JSON.stringify(hands));
  return hands;
}
