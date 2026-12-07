import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { Trace } from './ghost';

const handKey = (ids: string[]) => JSON.stringify([...ids].sort());

export class HandStats {
  private readonly updateCard: StatementSync;
  private readonly updateHand: StatementSync;
  private readonly summary: StatementSync;

  constructor(private readonly db: DatabaseSync) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const installed = db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='hand_outcomes'",
        )
        .get();
      db.exec(`
        CREATE TABLE IF NOT EXISTS card_outcomes(card TEXT PRIMARY KEY, plays INTEGER NOT NULL, matched INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS hand_outcomes(hand TEXT PRIMARY KEY, plays INTEGER NOT NULL, solved INTEGER NOT NULL);
      `);
      this.updateCard = db.prepare(
        'INSERT INTO card_outcomes VALUES(?,1,?) ON CONFLICT(card) DO UPDATE SET plays=plays+1, matched=matched+excluded.matched',
      );
      this.updateHand = db.prepare(
        'INSERT INTO hand_outcomes VALUES(?,1,?) ON CONFLICT(hand) DO UPDATE SET plays=plays+1, solved=solved+excluded.solved',
      );
      this.summary =
        db.prepare(`SELECT plays, solved FROM hand_outcomes WHERE hand=? AND
        (SELECT COUNT(*) FROM card_outcomes WHERE card IN (?,?,?,?) AND plays>=30)=4`);
      // Existing replay traces contain completed human runs. Import them once, atomically.
      if (!installed) {
        for (const run of db
          .prepare('SELECT rounds FROM recorded_runs')
          .iterate())
          for (const trace of JSON.parse(String(run.rounds)) as Trace[])
            this.add(trace);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  private add(trace: Trace) {
    trace.cards.forEach((card, i) =>
      this.updateCard.run(card, Number(trace.correctSlots[i])),
    );
    this.updateHand.run(handKey(trace.cards), Number(trace.hits === 4));
  }

  record(attempts: Trace[]) {
    if (!attempts.length) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const trace of attempts) this.add(trace);
      const ids = attempts[0].cards;
      const row = this.summary.get(handKey(ids), ...ids);
      this.db.exec('COMMIT');
      if (row)
        return {
          percent: Math.round((100 * Number(row.solved)) / Number(row.plays)),
          plays: Number(row.plays),
        };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
