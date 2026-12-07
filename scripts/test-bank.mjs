import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
// Synthetic milestones supplement the small public sample during full-match simulations.
const sample = JSON.parse(readFileSync('server/data/events.json', 'utf8'));
const groups = JSON.parse(readFileSync('shared/topic-categories.json', 'utf8'));
const rows = [...sample];
for (const region of ['India', 'United States'])
  for (const [topic, categories] of Object.entries(groups)) {
    for (let i = 0; i < 80; i++) {
      const id = 'fixture_' + region.replace(' ', '_') + '_' + topic + '_' + i;
      rows.push({
        ...sample[0],
        id,
        title: 'Practice milestone ' + id,
        year: 1500 + i * 5,
        date: null,
        category: categories[0],
        region,
        familiarity: (i % 3) + 1,
        fact: 'This is a synthetic testing milestone.',
      });
    }
  }
mkdirSync('.local-data', { recursive: true });
writeFileSync('.local-data/test-events.json', JSON.stringify(rows));
