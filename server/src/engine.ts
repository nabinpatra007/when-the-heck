import { randomInt, randomUUID } from 'node:crypto';
import type { EventRecord, Result, RoundResult } from '../../shared/game';
export function shuffle<T>(
  items: T[],
  below: (n: number) => number = randomInt,
): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// The earliest feasible choice leaves the most room for each remaining year.
function spacedYears(cards: EventRecord[], gap: number) {
  const found: number[] = [];
  for (const year of [...new Set(cards.map((c) => c.year))].sort(
    (a, b) => a - b,
  )) {
    if (!found.length || year - found.at(-1)! >= gap) found.push(year);
    if (found.length === 4) break;
  }
  return found;
}
// Sample candidate hands, then choose a span suited to this round.
export function draw(
  pool: EventRecord[],
  used: Set<string>,
  round: number,
  recent: ReadonlySet<string> = new Set(),
  below: (n: number) => number = randomInt,
) {
  const available = pool.filter(
    (e) => e.verificationStatus === 'verified' && !used.has(e.id),
  );
  const fresh = available.filter((e) => !recent.has(e.id));
  let gap = [4, 4, 4, 2, 1][round - 1];
  while (gap > 1 && spacedYears(available, gap).length < 4) gap--;
  const candidates = spacedYears(fresh, gap).length === 4 ? fresh : available;
  const groups = new Map<number, EventRecord[]>();
  for (const card of candidates) {
    const group = groups.get(card.year);
    if (group) group.push(card);
    else groups.set(card.year, [card]);
  }
  const years = [...groups.keys()].sort((a, b) => a - b);
  if (years.length < 4) throw Error('Not enough distinct verified years');
  const target = Math.max(
    3,
    (years.at(-1)! - years[0]) * [0.6, 0.35, 0.18, 0.08, 0.03][round - 1],
  );
  let best: EventRecord[] = [],
    cost = Infinity;
  for (let attempt = 0; attempt < 32; attempt++) {
    const start = below(years.length - 3);
    let end = start + 3;
    while (end + 1 < years.length && years[end + 1] - years[start] <= target)
      end++;
    if (attempt % 3 === 0) end = years.length - 1;
    const indices = [start];
    for (let i = 1; i < 4; i++) {
      const next = indices[i - 1] + 1;
      indices.push(next + below(end - next - (3 - i) + 1));
    }
    const hand = indices.map((i) => {
      const group = groups.get(years[i])!;
      return group[below(group.length)];
    });
    if (hand.some((c, i) => i > 0 && c.year - hand[i - 1].year < gap)) continue;
    const span = hand[3].year - hand[0].year;
    const penalty =
      hand.filter((c) => recent.has(c.id)).length * 100 +
      Math.abs(Math.log((span + 1) / (target + 1))) +
      (round <= 3
        ? hand.reduce((sum, c) => sum + 3 - c.familiarity, 0) * 0.45
        : 0);
    if (penalty < cost) {
      best = hand;
      cost = penalty;
    }
  }
  if (!best.length)
    best = spacedYears(candidates, gap).map((year) => {
      const bucket = groups.get(year)!;
      return bucket[below(bucket.length)];
    });
  best.forEach((e) => used.add(e.id));
  const ordered = shuffle(best, below);
  if (ordered.every((e, i) => !i || ordered[i - 1].year < e.year))
    [ordered[0], ordered[1]] = [ordered[1], ordered[0]];
  return ordered.map((e) => ({ ...e, bankId: e.id, id: randomUUID() }));
}
export type Entry = { ids: string[]; time: number };
export function matchedYears(ids: string[], cards: EventRecord[]) {
  const ordered = [...cards].sort((a, b) => a.year - b.year);
  return ids.filter((id, i) => id === ordered[i]?.id).length;
}
export function isCorrectOrder(ids: string[], cards: EventRecord[]) {
  return ids.length === 4 && matchedYears(ids, cards) === 4;
}
const defaultBonusMax = 3;
export function duelSpeedBonusMax(value = process.env.DUEL_SPEED_BONUS_MAX) {
  if (value === undefined) return defaultBonusMax;
  const max = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger((10 + max) * 6))
    throw Error(
      'DUEL_SPEED_BONUS_MAX must be a nonnegative integer within the safe match-score range',
    );
  return max;
}
export function score(
  ids: string[],
  entries: Map<string, Entry>,
  cards: EventRecord[],
  round: number,
  solo = false,
  playMs = 40000,
  bonusMax = defaultBonusMax,
): Result[] {
  const multiplier = !solo && round === 5 ? 2 : 1;
  const results: Result[] = ids.map((id) => {
    const entry = entries.get(id);
    const order = entry?.ids ?? [];
    const matches = solo || order.length === 4 ? matchedYears(order, cards) : 0;
    return {
      id,
      correct: order.length === 4 && matches === 4,
      time: entry?.time ?? null,
      order,
      points: matches * multiplier,
    };
  });
  if (solo) {
    for (const result of results) {
      if (result.correct && result.time !== null)
        result.speedRating = Math.round(
          100 * Math.max(0, Math.min(1, 1 - result.time / playMs)),
        );
    }
    return results;
  }
  const first = Math.min(
    ...results.filter((x) => x.correct).map((x) => x.time!),
  );
  for (const r of results)
    if (r.correct) {
      const delay = r.time! - first;
      const bonus =
        delay <= 100
          ? bonusMax
          : Math.max(0, bonusMax - Math.ceil(delay / 1000));
      r.speedBonus = bonus * multiplier;
      r.points = 10 * multiplier + r.speedBonus;
    }
  return results;
}
export function champion(ids: string[], history: RoundResult[]) {
  const stats = ids.map((id) =>
    history
      .flatMap((h) => h.results.filter((r) => r.id === id))
      .reduce(
        (s, r) => [
          s[0] + r.points,
          s[1] + Number(r.correct),
          s[2] - (r.correct ? r.time! : 0),
        ],
        [0, 0, 0],
      ),
  );
  for (let i = 0; i < 3; i++)
    if (stats[0][i] !== stats[1][i])
      return ids[Number(stats[1][i] > stats[0][i])];
  return null;
}
