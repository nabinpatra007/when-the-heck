import { expect, it } from 'vitest';
import { Accounts } from '../server/src/accounts';
import { HandStats } from '../server/src/hand-stats';
import { initReplayStore, type Trace } from '../server/src/ghost';

function attempt(cards: string[], correctSlots: boolean[]): Trace {
  return {
    cards,
    correctSlots,
    hits: correctSlots.filter(Boolean).length,
    ms: null,
    order: [],
  };
}
it('requires 30 plays per card, then reports the observed whole-hand rate independent of statement order', () => {
  const db = new Accounts(':memory:');
  try {
    initReplayStore(db);
    const stats = new HandStats(db.db),
      correct = [true, true, true, true],
      miss = [false, false, false, false];
    for (let i = 0; i < 30; i++)
      expect(
        stats.record([attempt(['a', 'b', 'c', 'x' + i], correct)]),
      ).toBeUndefined();
    for (let i = 0; i < 28; i++)
      expect(
        stats.record([attempt(['d', 'e', 'f', 'other' + i], miss)]),
      ).toBeUndefined();
    expect(
      stats.record([attempt(['a', 'b', 'c', 'd'], [true, true, false, false])]),
    ).toBeUndefined();
    expect(stats.record([attempt(['d', 'c', 'a', 'b'], correct)])).toEqual({
      percent: 50,
      plays: 2,
    });
    expect(stats.record([attempt(['a', 'b', 'c', 'd'], miss)])).toEqual({
      percent: 33,
      plays: 3,
    });
    expect(
      db.db
        .prepare("SELECT plays,matched FROM card_outcomes WHERE card='a'")
        .get(),
    ).toEqual({ plays: 33, matched: 32 });
  } finally {
    db.db.close();
  }
});
it('imports historical human traces once across service restarts', () => {
  const db = new Accounts(':memory:');
  try {
    initReplayStore(db);
    const past = attempt(['a', 'b', 'c', 'd'], [true, true, true, true]);
    db.db
      .prepare(
        'INSERT INTO recorded_runs(pack,topic,tier,rounds) VALUES(?,?,?,?)',
      )
      .run('india', 'cricket', 'tier', JSON.stringify([past]));
    new HandStats(db.db);
    new HandStats(db.db);
    expect(
      db.db.prepare('SELECT plays,solved FROM hand_outcomes').all(),
    ).toEqual([{ plays: 1, solved: 1 }]);
  } finally {
    db.db.close();
  }
});
