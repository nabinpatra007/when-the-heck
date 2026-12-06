import type { EventRecord, Pack } from '../../shared/game';
import type { Topic } from '../../shared/topics';

import categories from '../../shared/topic-categories.json';

export function topicPool(bank: EventRecord[], pack: Pack, topic: Topic) {
  return bank.filter(
    (card) =>
      card.verificationStatus === 'verified' &&
      (card.region === 'India') === (pack === 'india') &&
      (topic === 'random' || categories[topic].includes(card.category)),
  );
}
