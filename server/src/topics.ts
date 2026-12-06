import type { EventRecord, Pack } from '../../shared/game';
import type { Topic } from '../../shared/topics';

const categories: Record<Exclude<Topic, 'random'>, string[]> = {
  sports: ['Sports'],
  history: ['Indian history', 'World history'],
  geography: ['Geography and exploration'],
  science: [
    'Space exploration',
    'Science and discoveries',
    'Technology',
    'Inventions',
    'Internet history',
  ],
};

export function topicPool(bank: EventRecord[], pack: Pack, topic: Topic) {
  return bank.filter(
    (card) =>
      card.verificationStatus === 'verified' &&
      (card.region === 'India') === (pack === 'india') &&
      (topic === 'random' || categories[topic].includes(card.category)),
  );
}
