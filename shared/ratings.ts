export function rating(points: number) {
  return points <= 5
    ? 'Timeline Tourist'
    : points <= 10
      ? 'Era Explorer'
      : points <= 15
        ? 'Time Detective'
        : 'History Legend';
}
