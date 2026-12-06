import { randomInt, randomUUID } from 'node:crypto';
import type { EventRecord, Result, RoundResult } from '../../shared/game';
export function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// Sample candidate hands, then choose a span suited to this round.
export function draw(pool: EventRecord[], used: Set<string>, round: number) {
  const available = pool.filter(
    (e) => e.verificationStatus === 'verified' && !used.has(e.id),
  );
  let best: EventRecord[] = [],
    cost = Infinity;
  for (let i = 0; i < 100; i++) {
    const hand: EventRecord[] = [];
    for (const e of shuffle(available)) {
      if (!hand.some((x) => x.year === e.year)) hand.push(e);
      if (hand.length === 4) break;
    }
    if (hand.length !== 4) throw Error('Not enough distinct verified years');
    const years = hand.map((x) => x.year),
      span = Math.max(...years) - Math.min(...years);
    const penalty =
      Math.abs(Math.log((span + 1) / [300, 140, 70, 35, 12][round - 1])) +
      hand.filter((e) => round <= 2 && e.difficulty === 'hard').length * 0.8 +
      (4 - new Set(hand.map((x) => x.category)).size) * 0.1;
    if (penalty < cost) {
      best = hand;
      cost = penalty;
    }
  }
  best.forEach((e) => used.add(e.id));
  let ordered = shuffle(best);
  while (ordered.every((e, i) => i === 0 || ordered[i - 1].year < e.year))
    ordered = shuffle(best);
  return ordered.map((e) => ({ ...e, id: randomUUID() }));
}
export type Entry = { ids: string[]; time: number };
export function matchedYears(ids: string[], cards: EventRecord[]) {
  const ordered = [...cards].sort((a, b) => a.year - b.year);
  return ids.filter((id, i) => id === ordered[i]?.id).length;
}
export function isCorrectOrder(ids: string[], cards: EventRecord[]) {
  return ids.length === 4 && matchedYears(ids, cards) === 4;
}
export function score(
  ids: string[],
  entries: Map<string, Entry>,
  cards: EventRecord[],
  round: number,
  solo = false,
): Result[] {
  const results = ids.map((id) => {
    const entry = entries.get(id);
    return {
      id,
      correct: !!entry && isCorrectOrder(entry.ids, cards),
      time: entry?.time ?? null,
      order: entry?.ids ?? [],
      points: 0,
    };
  });
  if (solo) {
    for (const result of results)
      result.points = matchedYears(result.order, cards);
    return results;
  }
  const first = Math.min(
    ...results.filter((x) => x.correct).map((x) => x.time!),
  );
  for (const r of results)
    if (r.correct) {
      const delay = r.time! - first;
      r.points =
        (delay <= 100 ? 10 : Math.max(1, 10 - Math.ceil(delay / 1000))) *
        (round === 5 ? 2 : 1);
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
