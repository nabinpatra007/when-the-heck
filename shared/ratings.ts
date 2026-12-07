export function rating(points: number) {
  return points <= 5
    ? 'Timeline Tourist'
    : points <= 10
      ? 'Era Explorer'
      : points <= 15
        ? 'Time Detective'
        : 'History Legend';
}

export function duelHeadline(
  winner: string | null,
  you: string,
  score: number,
) {
  if (winner === null) return 'A dead heat!';
  if (winner === you)
    return score >= 40 ? 'History legend!' : 'You won the duel!';
  return score >= 30 ? 'Down to the wire!' : 'Your rematch awaits!';
}
