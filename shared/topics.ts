export const topics = [
  'random',
  'sports',
  'history',
  'geography',
  'science',
] as const;
export type Topic = (typeof topics)[number];
export const topicNames: Record<Topic, string> = {
  random: 'Random',
  sports: 'Sports',
  history: 'Historical Events',
  geography: 'Geography',
  science: 'Science & Tech',
};
