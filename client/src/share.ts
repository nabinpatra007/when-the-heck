import type { Snapshot } from '../../shared/game';
import { rating } from '../../shared/ratings';

export function resultCard(s: Snapshot, streak: number, origin: string) {
  const points = s.players.find((p) => p.id === s.you)?.score ?? 0;
  const lines = [
    s.dailyNumber ? 'When the Heck?! #' + s.dailyNumber : 'When the Heck?!',
    s.solo
      ? points + '/20 · ' + rating(points)
      : points +
        ' points · ' +
        (s.winner === null ? 'Draw' : s.winner === s.you ? 'Win' : 'Rematch?'),
  ];
  if (streak > 0) lines.push(streak + '-day streak');
  for (const round of s.history) {
    const mine = round.results.find((p) => p.id === s.you);
    const hits = round.cards.filter(
      (card, i) => mine?.order[i] === card.id,
    ).length;
    lines.push(
      'R' + round.round + '  ' + '🟩'.repeat(hits) + '⬜'.repeat(4 - hits),
    );
  }
  return [...lines, new URL('/', origin).href].join('\n');
}

export async function shareText(
  text: string,
  copy: (value: string) => Promise<void>,
) {
  void fetch('/api/metric/share_clicked', {
    method: 'POST',
    credentials: 'omit',
    keepalive: true,
  }).catch(() => {});
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  await copy(text);
}
