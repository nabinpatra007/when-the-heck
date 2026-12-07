import { beforeEach, afterEach, it, expect } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { Accounts } from '../server/src/accounts';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { topics } from '../shared/topics';
import { topicPool } from '../server/src/topics';
import { attachGame } from '../server/src/rooms';
import type { Snapshot, ServerEvents, Commands } from '../shared/game';
const bank = JSON.parse(
  readFileSync(
    process.env.EVENTS_PATH || '.local-data/test-events.json',
    'utf8',
  ),
);
let game: ReturnType<typeof attachGame>, url: string;
const clients: Socket<ServerEvents, Commands>[] = [];
let accounts: Accounts;
const cookies: string[] = [];
beforeEach(async () => {
  accounts = new Accounts(':memory:');
  cookies.length = 0;
  const http = createServer();
  game = attachGame(
    http,
    bank,
    {
      count: 35,
      play: 350,
      reveal: 60,
      grace: 400,
    },
    accounts,
  );
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
  url = 'http://127.0.0.1:' + (http.address() as AddressInfo).port;
});
afterEach(async () => {
  clients.splice(0).forEach((s) => s.close());
  await game.close();
  accounts.db.close();
});
async function client(identity: number | null = cookies.length) {
  if (identity !== null && !cookies[identity]) {
    const token = randomBytes(32).toString('hex');
    const user = accounts.db
      .prepare('INSERT INTO users(username,salt,hash) VALUES(?,?,?)')
      .run('tester' + identity, 'unused', 'unused');
    accounts.db
      .prepare('INSERT INTO sessions(key,user,expires) VALUES(?,?,?)')
      .run(
        createHash('sha256').update(token).digest('hex'),
        user.lastInsertRowid,
        Date.now() + 60000,
      );
    cookies[identity] = 'wth_session=' + token;
  }
  const s: Socket<ServerEvents, Commands> = io(url, {
    extraHeaders: identity === null ? {} : { Cookie: cookies[identity] },
    autoConnect: false,
    transports: ['websocket'],
    reconnection: false,
  });
  clients.push(s);
  await new Promise<void>((ok) => {
    s.once('connect', ok);
    s.connect();
  });
  return s;
}
function next<K extends keyof ServerEvents>(
  s: Socket<ServerEvents, Commands>,
  event: K,
): Promise<Parameters<ServerEvents[K]>[0]> {
  return new Promise((resolve) =>
    (s.once as (ev: K, f: (v: Parameters<ServerEvents[K]>[0]) => void) => void)(
      event,
      resolve,
    ),
  );
}
async function pair() {
  const a = await client(),
    b = await client();
  const created = next(a, 'room_created');
  a.emit('create_room', { name: 'Ada' });
  const seat = await created;
  const joined = next(b, 'player_joined');
  b.emit('join_room', { code: seat.code, name: 'Mira' });
  await joined;
  return { a, b, seat };
}
it('synchronizes, excludes solution data, rejects invalid/duplicate/stale answers and expires at deadline', async () => {
  const { a, b } = await pair(),
    pa = next(a, 'round_started'),
    pb = next(b, 'round_started');
  a.emit('player_ready', {});
  b.emit('player_ready', {});
  const [sa, sb] = await Promise.all([pa, pb]);
  expect(sa.cards).toEqual(sb.cards);
  expect(sa.years).toEqual(sb.years);
  expect(sa.years).toEqual(
    sa.cards
      .map((c) => bank.find((e: { title: string }) => e.title === c.title).year)
      .sort((a: number, b: number) => a - b),
  );
  expect(sa.deadline).toBe(sb.deadline);
  expect(sa.history).toEqual([]);
  sa.cards.forEach((c) =>
    expect(Object.keys(c).sort()).toEqual(['id', 'title']),
  );
  const ids = sa.cards.map((c) => c.id);
  for (const v of [
    { round: 2, ids },
    { round: 1, ids: [ids[0], ...ids.slice(0, 3)] },
    { round: 1, ids: [crypto.randomUUID(), ...ids.slice(1)] },
  ]) {
    const err = next(a, 'game_error');
    a.emit('submit_answer', v);
    await err;
  }
  const acc = next(a, 'submission_accepted');
  const rivalView = next(b, 'opponent_submitted');
  a.emit('submit_answer', { round: 1, ids });
  const accepted = await acc;
  expect(accepted.ownCorrect).toBe(false);
  expect(accepted.ownMatched).toBe(
    sa.cards.filter(
      (card, i) =>
        bank.find((record: { title: string }) => record.title === card.title)
          .year === sa.years[i],
    ).length,
  );
  const opponent = await rivalView;
  expect(opponent.ownCorrect).toBeNull();
  expect(opponent.ownMatched).toBeNull();
  const dup = next(a, 'game_error');
  a.emit('submit_answer', { round: 1, ids });
  await dup;
  const end = await next(b, 'round_ended');
  expect(end.history[0].results.find((p) => p.id === end.you)?.time).toBe(null);
  const late = next(b, 'game_error');
  b.emit('submit_answer', { round: 1, ids });
  await late;
});
it('restores the same seat, enforces both ready and handles forfeit', async () => {
  const { a, b, seat } = await pair();
  const off = next(b, 'player_disconnected');
  a.close();
  await off;
  const stranger = await client();
  const denied = next(stranger, 'game_error');
  stranger.emit('reconnect_player', seat);
  expect((await denied).message).toContain('account');
  const c = await client(0);
  const back = next(c, 'room_updated');
  c.emit('reconnect_player', seat);
  const s = await back;
  expect(s.players).toHaveLength(2);
  expect(s.phase).toBe('lobby');
  const begin = next(c, 'round_started');
  b.emit('player_ready', {});
  c.emit('player_ready', {});
  await begin;
  const end = next(b, 'room_updated');
  c.close();
  expect((await end).forfeit).toBe(true);
  const lobby = next(b, 'room_updated');
  b.emit('return_to_lobby', {});
  const restored = await lobby;
  expect(restored.phase).toBe('lobby');
  expect(restored.code).toBe(seat.code);
  expect(restored.players).toHaveLength(1);
});
it('cancels matchmaking and pairs only waiting sockets', async () => {
  const a = await client(),
    b = await client(),
    c = await client();
  const q = next(a, 'queued');
  a.emit('find_match', { name: 'A' });
  await q;
  a.emit('cancel_matchmaking', {});
  await new Promise((ok) => setTimeout(ok, 15));
  const qb = next(b, 'queued');
  b.emit('find_match', { name: 'B' });
  await qb;
  const found = next(b, 'match_found');
  c.emit('find_match', { name: 'C' });
  expect((await found).players.map((p) => p.name)).toEqual(['B', 'C']);
});
it('finishes all five rounds, caps scores and accepts a mutual rematch in the same room', async () => {
  const { a, b, seat } = await pair();
  const snapshots: Snapshot[] = [];
  for (const p of [a, b])
    p.on('round_started', (s) => {
      if (p === a) snapshots.push(s);
      const year = (title: string) =>
        bank.find((e: { title: string }) => e.title === title).year;
      p.emit('submit_answer', {
        round: s.round,
        ids: [...s.cards]
          .sort((x, y) => year(x.title) - year(y.title))
          .map((x) => x.id),
      });
    });
  const final = next(a, 'match_ended');
  a.emit('player_ready', {});
  b.emit('player_ready', {});
  const s = await final;
  expect(s.history).toHaveLength(5);
  expect(s.players.map((p) => p.score)).toEqual([78, 78]);
  expect(snapshots).toHaveLength(5);
  const rematch = next(a, 'round_started');
  a.emit('request_rematch', {});
  b.emit('request_rematch', {});
  const again = await rematch;
  expect(again.code).toBe(seat.code);
  expect(again.history).toHaveLength(0);
  expect(again.round).toBe(1);
});

it.each(
  (['india', 'world'] as const).flatMap((pack) =>
    topics.map((topic) => ({ pack, topic })),
  ),
)(
  'finishes a five-round $pack/$topic run and resets for replay',
  async ({ pack, topic }) => {
    const eligible = topicPool(bank, pack, topic);
    expect(
      new Set(eligible.map((card) => card.year)).size,
    ).toBeGreaterThanOrEqual(20);
    const a = await client(null);
    const seen = new Set<string>();
    a.on('round_started', (s) => {
      expect(s.players).toHaveLength(1);
      expect(s.solo).toBe(true);
      expect(s.pack).toBe(pack);
      expect(s.topic).toBe(topic);
      const cards = s.cards
        .map((c) => {
          const record = eligible.find((e) => e.title === c.title)!;
          expect(record.region === 'India').toBe(pack === 'india');
          seen.add(c.title);
          return { id: c.id, year: record.year };
        })
        .sort((x, y) => x.year - y.year);
      if (s.round === 1) [cards[0], cards[1]] = [cards[1], cards[0]];
      a.emit('submit_answer', { round: s.round, ids: cards.map((c) => c.id) });
    });
    const final = next(a, 'match_ended');
    a.emit('create_room', { name: 'Player', solo: true, pack, topic });
    const s = await final;
    expect(s.players[0].score).toBe(18);
    expect(
      accounts.db.prepare('SELECT COUNT(*) AS n FROM results').get()?.n,
    ).toBe(0);
    expect(seen.size).toBe(20);
    const replay = next(a, 'countdown_started');
    a.emit('request_rematch', {});
    expect((await replay).players[0].score).toBe(0);
  },
);
it('queues opponents by category', async () => {
  const a = await client(),
    b = await client(),
    c = await client();
  const qa = next(a, 'queued');
  a.emit('find_match', { name: 'Ada', pack: 'india' });
  await qa;
  const qb = next(b, 'queued');
  b.emit('find_match', { name: 'Bea', pack: 'world' });
  await qb;
  const differentTopic = await client();
  const queued = next(differentTopic, 'queued');
  differentTopic.emit('find_match', {
    name: 'Rae',
    pack: 'india',
    topic: 'sports',
  });
  await queued;
  const found = next(a, 'match_found');
  c.emit('find_match', { name: 'Cam', pack: 'india' });
  const s = await found;
  expect(s.pack).toBe('india');
  expect(s.players.map((p) => p.name)).toEqual(['Ada', 'Cam']);
});

it.each([true, false])(
  'private duel with guest host and signed-in rival %s',
  async (signed) => {
    const a = await client(null),
      b = await client(signed ? 0 : null);
    const denied = next(a, 'game_error');
    a.emit('find_match', { name: 'Guest' });
    expect((await denied).message).toContain('Sign in');
    const seat = next(a, 'room_created');
    a.emit('create_room', { name: 'A' });
    const { code } = await seat;
    const joined = next(b, 'player_joined');
    b.emit('join_room', { code, name: 'B' });
    await joined;
    const final = next(a, 'match_ended');
    a.emit('player_ready', {});
    b.emit('player_ready', {});
    expect((await final).canSave).toBe(true);
    expect(accounts.db.prepare('SELECT count(*) n FROM results').get()?.n).toBe(
      Number(signed),
    );
  },
);

it('falls back to a private server-driven practice rival without granting duel wins', async () => {
  const a = await client();
  const oldMin = process.env.GHOST_MIN_WAIT_MS,
    oldMax = process.env.GHOST_MAX_WAIT_MS;
  process.env.GHOST_MIN_WAIT_MS = '2';
  process.env.GHOST_MAX_WAIT_MS = '3';
  try {
    const found = next(a, 'match_found');
    a.emit('find_match', { name: 'Ace' });
    const lobby = await found;
    expect(lobby.players).toHaveLength(2);
    expect(lobby.cards).toHaveLength(0);
    const final = next(a, 'match_ended');
    a.on('round_started', (s) => {
      expect(Object.keys(s.cards[0]).sort()).toEqual(['id', 'title']);
      expect(JSON.stringify(s)).not.toContain('bankId');
      a.emit('submit_answer', {
        round: s.round,
        ids: s.cards.map((c) => c.id),
      });
    });
    a.emit('player_ready', {});
    expect((await final).practiceRival).toBe(true);
    expect(
      accounts.db.prepare('SELECT SUM(plays) AS n FROM card_outcomes').get()?.n,
    ).toBe(20);
    expect(accounts.progress(1)).toMatchObject({
      duels: 0,
      wins: 0,
      soloRuns: 1,
    });
  } finally {
    if (oldMin === undefined) delete process.env.GHOST_MIN_WAIT_MS;
    else process.env.GHOST_MIN_WAIT_MS = oldMin;
    if (oldMax === undefined) delete process.env.GHOST_MAX_WAIT_MS;
    else process.env.GHOST_MAX_WAIT_MS = oldMax;
  }
}, 12000);
it('permits one paid re-lock before the original deadline', async () => {
  const s = await client(null);
  const start = next(s, 'round_started');
  s.emit('create_room', { name: 'T', solo: true, secondChance: true });
  const r = await start;
  const ids = r.cards.map((c) => c.id);
  const first = next(s, 'submission_accepted');
  s.emit('submit_answer', { round: 1, ids });
  expect((await first).retryAvailable).toBe(true);
  const correct = r.cards
    .slice()
    .sort(
      (a, b) =>
        bank.find((v: { title: string }) => v.title === a.title).year -
        bank.find((v: { title: string }) => v.title === b.title).year,
    )
    .map((c) => c.id);
  const done = next(s, 'round_ended');
  s.emit('submit_answer', { round: 1, ids: correct });
  expect((await done).history[0].results[0].points).toBe(3);
  const error = next(s, 'game_error');
  s.emit('submit_answer', { round: 1, ids });
  await error;
});
it('deals matching daily statements and blocks a second account attempt', async () => {
  const a = await client(0),
    b = await client(null),
    again = await client(0);
  const rounds = Promise.all([
    next(a, 'round_started'),
    next(b, 'round_started'),
  ]);
  for (const s of [a, b])
    s.emit('create_room', { name: 'Daily', solo: true, daily: true });
  const [x, y] = await rounds;
  expect(x.cards.map((c) => c.title)).toEqual(y.cards.map((c) => c.title));
  expect(x.years).toEqual(y.years);
  const denied = next(again, 'game_error');
  again.emit('create_room', { name: 'Again', solo: true, daily: true });
  expect((await denied).message).toMatch(/already started/);
});

it('publishes the qualified hand percentage only after both players finish', async () => {
  const { a, b } = await pair();
  const opening = next(a, 'round_started');
  a.emit('player_ready', {});
  b.emit('player_ready', {});
  const start = await opening;
  const sorted = start.cards
    .map((card) => ({
      id: card.id,
      record: bank.find((e: { title: string }) => e.title === card.title),
    }))
    .sort((x, y) => x.record.year - y.record.year);
  for (const { record } of sorted)
    accounts.db
      .prepare('INSERT INTO card_outcomes VALUES(?,28,14)')
      .run(record.id);
  const locked = next(b, 'opponent_submitted');
  const correct = sorted.map((c) => c.id);
  a.emit('submit_answer', { round: 1, ids: [correct[1], correct[0], correct[2], correct[3]] });
  expect((await locked).history).toEqual([]);
  const closed = next(b, 'round_ended');
  b.emit('submit_answer', { round: 1, ids: correct });
  const reveal = (await closed).history[0];
  expect(reveal.handAccuracy).toEqual({ percent: 50, plays: 2 });
  expect(reveal.results.map((r) => r.points)).toEqual([2, 13]);
  expect(reveal.results.map((r) => r.speedBonus)).toEqual([undefined, 3]);
});
