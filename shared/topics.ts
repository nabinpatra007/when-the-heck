export const topics = [
  'random',
  'sports',
  'history',
  'geography',
  'science',
  'cinema',
  'cricket',
] as const;
export type Topic = (typeof topics)[number];
export const topicNames: Record<Topic, string> = {
  random: 'Random',
  sports: 'Sports',
  history: 'Historical Events',
  geography: 'Geography',
  cinema: 'Cinema & Music',
  cricket: 'Cricket',
  science: 'Science & Tech',
};
