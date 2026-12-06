import { createHash, randomInt } from 'node:crypto';
import type { EventRecord, Pack } from '../../shared/game';
import type { Topic } from '../../shared/topics';
import type { Accounts } from './accounts';

export type Trace = {
  cards: string[];
  order: number[];
  ms: number | null;
  hits: number;
  correctSlots: boolean[];
};
export type Ghost = {
  name: string;
  tier: number;
  replay?: Trace[];
  samples: Trace[][];
};
const hashTier = (tier: number) =>
  createHash('sha256')
    .update('wth-skill-' + tier)
    .digest('hex');
const tierOf = (ratio: number) => Math.min(4, Math.floor(ratio * 5));
export const practiceEnabled = () => process.env.GHOST_ENABLED !== 'false';
export function searchDelay() {
  const min = Number(process.env.GHOST_MIN_WAIT_MS ?? 8000),
    max = Number(process.env.GHOST_MAX_WAIT_MS ?? 20000);
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    min < 0 ||
    max < min ||
    max > 600000
  )
    throw Error('Invalid ghost wait range');
  return randomInt(min, max + 1);
}
export function initReplayStore(store: Accounts) {
  store.db
    .exec(`CREATE TABLE IF NOT EXISTS recorded_runs(id INTEGER PRIMARY KEY,pack TEXT NOT NULL,topic TEXT NOT NULL,tier TEXT NOT NULL,rounds TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS replay_pool ON recorded_runs(pack,topic);
 CREATE TABLE IF NOT EXISTS recent_hands(user INTEGER NOT NULL,run TEXT NOT NULL, cards TEXT NOT NULL,accuracy REAL NOT NULL, PRIMARY KEY(user,run));`);
}
export function remember(
  store: Accounts,
  pack: Pack,
  topic: Topic,
  rounds: Trace[],
  user: number | null,
  run: string,
  human: boolean,
) {
  if (rounds.length !== 5) return;
  const ratio = rounds.reduce((sum, r) => sum + r.hits, 0) / 20;
  if (human)
    store.db
      .prepare(
        'INSERT INTO recorded_runs(pack,topic,tier,rounds) VALUES(?,?,?,?)',
      )
      .run(pack, topic, hashTier(tierOf(ratio)), JSON.stringify(rounds));
  if (user) {
    store.db
      .prepare('INSERT OR IGNORE INTO recent_hands VALUES(?,?,?,?)')
      .run(user, run, JSON.stringify(rounds.flatMap((r) => r.cards)), ratio);
    store.db
      .prepare(
        'DELETE FROM recent_hands WHERE user=? AND rowid NOT IN (SELECT rowid FROM recent_hands WHERE user=? ORDER BY rowid DESC LIMIT 5)',
      )
      .run(user, user);
  }
}
const prefixes =
  'Velvet Amber Blue Silver Retro Mint Quiet Cosmic Scarlet Teal Vinyl Copper Neon Golden Electric Lucky Velvet Bombay Solar Lunar Pixel Sunny Crimson Maple Paper Indie'.split(
    ' ',
  );
const suffixes =
  'Fox Moth Tiger Owl Otter Chai Scout Finch Comet Radio Mango Cricket Wren Rook Panda Dawn Bee Reel Echo'.split(
    ' ',
  );
export function chooseGhost(
  store: Accounts,
  pack: Pack,
  topic: Topic,
  user: number,
  pool: EventRecord[],
): Ghost {
  const recent = store.db
    .prepare(
      'SELECT cards,accuracy FROM recent_hands WHERE user=? ORDER BY rowid DESC LIMIT 5',
    )
    .all(user);
  const played = new Set(
    recent.flatMap((r) => JSON.parse(String(r.cards)) as string[]),
  );
  const tier = recent.length
    ? tierOf(
        recent.reduce((sum, r) => sum + Number(r.accuracy), 0) / recent.length,
      )
    : 2;
  const ids = new Set(pool.map((c) => c.id));
  const samples: Trace[][] = Array.from({ length: 5 }, () => []);
  let replay: Trace[] | undefined,
    distance = 2;
  for (const row of store.db
    .prepare(
      'SELECT tier,rounds FROM recorded_runs WHERE pack=? AND topic=? ORDER BY id DESC LIMIT 1000',
    )
    .all(pack, topic)) {
    const rounds: Trace[] = JSON.parse(String(row.rounds));
    rounds.forEach((r, i) => samples[i].push(r));
    const delta = Math.abs(
      tier - [0, 1, 2, 3, 4].find((t) => hashTier(t) === row.tier)!,
    );
    if (
      delta >= distance ||
      rounds.flatMap((r) => r.cards).some((id) => !ids.has(id)) ||
      rounds.flatMap((r) => r.cards).filter((id) => played.has(id)).length > 4
    )
      continue;
    distance = delta;
    replay = rounds;
  }
  return {
    tier,
    replay,
    samples,
    name:
      prefixes[randomInt(prefixes.length)] +
      suffixes[randomInt(suffixes.length)] +
      (randomInt(3) === 0 ? String(randomInt(10, 100)) : ''),
  };
}
export function adjacentError(cards: EventRecord[], rng = Math.random) {
  const ordered = [...cards].sort((a, b) => a.year - b.year);
  const weights = ordered
    .slice(1)
    .map((e, i) => 1 / (e.year - ordered[i].year));
  let n = rng() * weights.reduce((a, b) => a + b, 0),
    pos = 0;
  while (pos < 2 && (n -= weights[pos]) > 0) pos++;
  [ordered[pos], ordered[pos + 1]] = [ordered[pos + 1], ordered[pos]];
  return ordered.map((c) => c.id);
}
export function ghostAnswer(
  g: Ghost,
  round: number,
  cards: (EventRecord & { bankId: string })[],
  rng = Math.random,
) {
  const i = round - 1,
    original = g.replay?.[i];
  if (original)
    return original.ms === null
      ? null
      : {
          ms: original.ms,
          ids: original.order.map((index) => cards[index].id),
        };
  const data = g.samples[i],
    trained = data.length >= 200;
  const times = data.flatMap((s) => (s.ms === null ? [] : [s.ms]));
  const timeout = trained
    ? 1 - times.length / data.length
    : [0.03, 0.04, 0.05, 0.07, 0.08][i];
  if (rng() < timeout) return null;
  const sorted = [...cards].sort((a, b) => a.year - b.year);
  const span = sorted[3].year - sorted[0].year;
  const history = g.samples.flat();
  let seen = 0,
    hits = 0;
  const bankIds = new Set(cards.map((c) => c.bankId));
  for (const s of history)
    s.cards.forEach((id, j) => {
      if (bankIds.has(id)) {
        seen++;
        hits += Number(s.correctSlots[j]);
      }
    });
  const difficulty = seen
    ? 0.7 - hits / seen
    : cards.reduce((a, c) => a + Number(c.difficulty === 'hard'), 0) / 12;
  const normal =
    Math.sqrt(-2 * Math.log(Math.max(Number.EPSILON, rng()))) *
    Math.cos(2 * Math.PI * rng());
  const base =
    trained && times.length
      ? times[Math.floor(rng() * times.length)]
      : [12000, 16000, 20000, 24000, 27000][i] * Math.exp(0.35 * normal);
  const ms = Math.max(
    500,
    Math.min(
      38000,
      Math.round(
        base *
          (1 + 0.16 / (1 + span / 30) + 0.2 * difficulty) *
          (rng() < 0.04 ? 0.45 : 1) +
          rng() * 401 -
          200,
      ),
    ),
  );
  const rate =
    trained && times.length
      ? data.filter((s) => s.hits === 4).length / times.length
      : [0.85, 0.78, 0.68, 0.58, 0.45][i];
  const correct =
    rng() <
    Math.min(
      0.96,
      Math.max(0.05, rate + 0.065 * (g.tier - 2) - 0.25 * difficulty),
    );
  return {
    ms,
    ids: correct ? sorted.map((c) => c.id) : adjacentError(cards, rng),
  };
}
