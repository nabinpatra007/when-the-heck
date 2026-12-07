import { it, expect } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { io } from 'socket.io-client';
import { Accounts, accountRoutes } from '../server/src/accounts';
import { attachGame } from '../server/src/rooms';
import type { Snapshot, EventRecord } from '../shared/game';

it('records server-scored runs once and keeps the authenticated profile across restarts', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wth-'));
  const file = path.join(dir, 'profile.sqlite');
  const store = new Accounts(file);
  const app = express();
  app.use('/account', accountRoutes(store));
  const http = createServer(app);
  const bank: EventRecord[] = JSON.parse(
    readFileSync(process.env.EVENTS_PATH || '.local-data/test-events.json', 'utf8'),
  );
  const game = attachGame(
    http,
    bank,
    { count: 15, play: 400, reveal: 15, grace: 200 },
    store,
  );
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (http.address() as AddressInfo).port;
  const post = (route: string, body: object, cookie = '', origin = base) =>
    fetch(base + '/account/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie, origin },
      body: JSON.stringify(body),
    });
  const credentials = {
    username: 'ArcadeFan',
    password: 'test passphrase for a game',
  };
  const status = (cookie: string) =>
    fetch(base + '/account', { headers: { cookie } }).then((r) => r.json());
  try {
    const sign = await post('signup', credentials);
    expect(sign.status).toBe(201);
    const cookie = sign.headers.get('set-cookie')!.split(';')[0];
    expect(sign.headers.get('set-cookie')).toContain('HttpOnly');
    expect(
      (await post('signup', { ...credentials, username: 'arcadefan' })).status,
    ).toBe(409);
    expect(
      (await post('login', { ...credentials, password: 'long wrong password' }))
        .status,
    ).toBe(401);
    expect(
      (await post('logout', {}, cookie, 'https://elsewhere.invalid')).status,
    ).toBe(403);
    const socket = io(base, {
      transports: ['websocket'],
      extraHeaders: { Cookie: cookie },
      reconnection: false,
    });
    try {
      socket.on('round_started', (s: Snapshot) => {
        const sorted = [...s.cards].sort(
          (a, b) =>
            bank.find((e) => e.title === a.title)!.year -
            bank.find((e) => e.title === b.title)!.year,
        );
        socket.emit('submit_answer', {
          round: s.round,
          ids: sorted.map((c) => c.id),
        });
      });
      for (let run = 0; run < 2; run++) {
        const ended = new Promise<void>((resolve) =>
          socket.once('match_ended', () => resolve()),
        );
        if (run === 0)
          socket.emit('create_room', {
            name: 'Player',
            solo: true,
            pack: 'india',
            topic: 'history',
          });
        else socket.emit('request_rematch', {});
        await ended;
        expect((await status(cookie)).account).toMatchObject({
          soloRuns: run + 1,
          duels: 0,
          bests: [{ pack: 'india', topic: 'history', score: 20 }],
        });
      }
      // A completed duel contributes to both signed-in accounts.
      socket.emit('leave_room', {});
      const rivalSignup = await post('signup', {
        ...credentials,
        username: 'RivalPlayer',
      });
      const rivalCookie = rivalSignup.headers.get('set-cookie')!.split(';')[0];
      const guest = io(base, {
        extraHeaders: { Cookie: rivalCookie },
        transports: ['websocket'],
        reconnection: false,
      });
      try {
        const seat = new Promise<string>((resolve) =>
          socket.once('room_created', (data) => resolve(data.code)),
        );
        socket.emit('create_room', {
          name: 'Player',
          pack: 'world',
          topic: 'sports',
        });
        const code = await seat;
        const joined = new Promise<void>((resolve) =>
          guest.once('player_joined', () => resolve()),
        );
        guest.emit('join_room', { name: 'Guest', code });
        await joined;
        guest.on('round_started', (s: Snapshot) =>
          guest.emit('submit_answer', {
            round: s.round,
            ids: s.cards.map((c) => c.id),
          }),
        );
        const ended = new Promise<void>((resolve) =>
          socket.once('match_ended', () => resolve()),
        );
        socket.emit('player_ready', {});
        guest.emit('player_ready', {});
        await ended;
        expect((await status(cookie)).account).toMatchObject({
          soloRuns: 2,
          duels: 1,
          wins: 1,
          currentStreak: 1,
          longestStreak: 1,
        });
      } finally {
        guest.disconnect();
      }
    } finally {
      socket.disconnect();
    }
    const login = await post('login', {
      ...credentials,
      username: 'arcadefan',
    });
    const other = login.headers.get('set-cookie')!.split(';')[0];
    expect((await status(other)).account.soloRuns).toBe(2);
    const reopened = new Accounts(file);
    try {
      expect(reopened.progress(reopened.owner(other)!)).toEqual(
        (await status(other)).account,
      );
    } finally {
      reopened.db.close();
    }
    await post('logout', {}, cookie);
    expect((await status(cookie)).account).toBeNull();
    expect((await status(other)).account.username).toBe('ArcadeFan');
    expect((await post('delete', credentials)).status).toBe(401);
    const owner = store.owner(other)!;
    expect((await post('delete', credentials, other)).status).toBe(200);
    expect((await status(other)).account).toBeNull();
    for (const table of [
      'recent_hands',
      'results',
      'daily_attempts',
      'sessions',
    ])
      expect(
        store.db
          .prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE user=?')
          .get(owner)?.n,
      ).toBe(0);
  } finally {
    await game.close();
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('counts distinct days, keeps yesterday active and preserves the longest streak after a gap', () => {
  const store = new Accounts(':memory:');
  try {
    store.db.exec(
      "INSERT INTO users(id,username,salt,hash) VALUES(1,'Alice','unused','unused')",
    );
    const today = Math.floor(Date.now() / 86400000);
    const save = (run: string, day: number | null) =>
      store.db
        .prepare(
          "INSERT INTO results(run,user,pack,topic,solo,score,won,completedDay) VALUES(?,1,'world','random',1,12,0,?)",
        )
        .run(run, day);
    save('legacy', null);
    expect(store.progress(1)).toMatchObject({
      soloRuns: 1,
      currentStreak: 0,
      longestStreak: 0,
    });
    for (const ago of [8, 7, 6]) save('older' + ago, today - ago);
    expect(store.progress(1)).toMatchObject({
      currentStreak: 0,
      longestStreak: 3,
    });
    save('yesterday', today - 1);
    save('same-day', today - 1);
    expect(store.progress(1)).toMatchObject({
      currentStreak: 1,
      longestStreak: 3,
    });
    save('today', today);
    expect(store.progress(1)).toMatchObject({
      currentStreak: 2,
      longestStreak: 3,
    });
  } finally {
    store.db.close();
  }
});

it('ranks eligible scores by points then time and includes the viewer below the top twenty', () => {
  const store = new Accounts(':memory:');
  try {
    for (let i = 1; i <= 23; i++) {
      store.db
        .prepare('INSERT INTO users(id,username,salt,hash) VALUES(?,?,?,?)')
        .run(i, 'Player' + i, 'x', 'x');
      store.record(
        'r' + i,
        i,
        'world',
        'random',
        true,
        i === 1 ? 20 : 15,
        false,
        i === 23 ? 'ghost' : 'daily',
        1000 * i,
      );
    }
    const board = store.leaderboard(22, 'world', 'daily');
    expect(board.top).toHaveLength(20);
    expect(board.top[0].username).toBe('Player1');
    expect(board.own?.rank).toBe(22);
    expect(store.leaderboard(23, 'world', 'weekly').own).toBeNull();
  } finally {
    store.db.close();
  }
});
