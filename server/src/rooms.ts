import { duelSpeedBonusMax } from './engine';
import { HandStats } from './hand-stats';
import { countEvent } from './analytics';
import { reportReference } from './reports';
import { challengeDay, dailyPack, dailyDeal } from './daily';
import { allowsOrigin, secureCookies } from './origins';
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  schemas,
  type Commands,
  type Pack,
  type ServerEvents,
  type Person,
  type Snapshot,
  type EventRecord,
  type Notices,
  type RoundResult,
} from '../../shared/game';
import type { Topic } from '../../shared/topics';
import type { Accounts } from './accounts';
import {
  chooseGhost,
  ghostAnswer,
  initReplayStore,
  practiceEnabled,
  remember,
  searchDelay,
  type Ghost,
  type Trace,
} from './ghost';
import { topicPool } from './topics';
import { draw, score, champion, matchedYears, type Entry } from './engine';

type Peer = Socket<Commands, ServerEvents>;
type Player = Person & {
  key: string;
  account: number | null;
  token: string;
  socket?: Peer;
  grace?: NodeJS.Timeout;
};
type Room = {
  code: string;
  phase: Snapshot['phase'];
  players: Player[];
  round: number;
  start: number;
  deadline: number;
  cards: EventRecord[];
  used: Set<string>;
  entries: Map<string, Entry>;
  history: RoundResult[];
  timer?: NodeJS.Timeout;
  solo: boolean;
  quick: boolean;
  secondChance?: boolean;
  retried?: boolean;
  ghost?: Ghost;
  ghostTimer?: NodeJS.Timeout;
  traces: Map<string, Trace[]>;
  pack: Pack;
  topic: Topic;
  pool: EventRecord[];
  winner: string | null;
  forfeit: boolean;
  created: number;
  daily?: { day: number; hands: ReturnType<typeof draw>[] };
  previousBest: number;
  runId: string;
};
export function attachGame(
  http: HttpServer,
  bank: EventRecord[],
  timing = { play: 40000, count: 3000, reveal: 5000, grace: 30000 },
  accounts: Accounts | null = null,
) {
  const bonusMax = duelSpeedBonusMax();
  if (accounts) initReplayStore(accounts);
  const handStats = accounts ? new HandStats(accounts.db) : null;
  const waits = new Map<Peer, NodeJS.Timeout>();
  function unqueue(peer: Peer) {
    clearTimeout(waits.get(peer));
    waits.delete(peer);
    queue.delete(peer);
  }
  const io = new Server<Commands, ServerEvents>(http, {
    maxHttpBufferSize: 4096,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      try {
        cb(null, allowsOrigin(origin, req.headers.host));
      } catch {
        cb(null, false);
      }
    },
  });
  const secret = randomBytes(32),
    sign = (id: string) =>
      createHmac('sha256', secret).update(id).digest('hex');
  const keys = new WeakMap<object, string>();
  io.engine.on('initial_headers', (headers, req) => {
    const raw = (req.headers.cookie ?? '').match(
      /(?:^|; )wth_device=([a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/,
    );
    const id =
      raw && sign(raw[1]) === raw[2] ? raw[1] : randomBytes(16).toString('hex');
    keys.set(req, id);
    headers['set-cookie'] = [
      `wth_device=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureCookies() ? '; Secure' : ''}`,
    ];
  });
  const recentlyDealt = new Map<string, string[]>();
  const rooms = new Map<string, Room>(),
    members = new Map<string, Room>(),
    queue = new Map<
      Peer,
      { key: string; name: string; pack: Pack; topic: Topic; joined: number }
    >(),
    rate = new Map<string, { n: number; end: number }>();
  function requireAccount(peer?: Peer) {
    const owner = accounts?.owner(peer?.request.headers.cookie);
    if (!owner) throw Error('Sign in to play a duel.');
    return owner;
  }
  function verifySeat(p: Player, peer: Peer) {
    if (requireAccount(peer) !== p.account)
      throw Error('Sign in with the account that joined this duel.');
  }
  function verifyDuel(r: Room) {
    if (!r.solo)
      for (const p of r.players) {
        if (r.ghost && p === r.players[1]) continue;
        if (!p.socket) throw Error('Both players must be connected.');
        if (r.quick || p.account) verifySeat(p, p.socket);
      }
  }
  function clean(r: Room) {
    clearTimeout(r.timer);
    clearTimeout(r.ghostTimer);
    for (const p of r.players) {
      clearTimeout(p.grace);
      if (p.socket) members.delete(p.socket.id);
    }
    rooms.delete(r.code);
  }
  function send(r: Room, event: Notices = 'room_updated') {
    for (const p of r.players)
      if (p.socket) {
        const ownEntry = r.entries.get(p.id);
        const matched =
          r.phase === 'playing' && ownEntry
            ? matchedYears(ownEntry.ids, r.cards)
            : null;
        const snapshot: Snapshot = {
          code: r.code,
          solo: r.solo,
          pack: r.pack,
          topic: r.topic,
          phase: r.phase,
          you: p.id,
          round: r.round,
          now: Date.now(),
          start: r.start,
          deadline: r.deadline,
          history: r.history,
          winner: r.winner,
          forfeit: r.forfeit,
          players: r.players.map(({ id, name, ready, score, online }) => ({
            id,
            name,
            ready,
            score,
            online,
            locked: r.entries.has(id),
          })),
          cards:
            r.phase === 'playing'
              ? r.cards.map(({ id, title }) => ({ id, title }))
              : [],
          years:
            r.phase === 'playing'
              ? r.cards.map((card) => card.year).sort((a, b) => a - b)
              : [],
          ...(r.solo && r.phase === 'final'
            ? { previousBest: r.previousBest, resultId: r.runId }
            : {}),
          dailyNumber: r.daily?.day,
          practiceRival:
            r.phase === 'final' &&
            !!r.ghost &&
            process.env.GHOST_DISCLOSURE !== 'none',
          canSave:
            !r.quick &&
            !r.solo &&
            r.phase === 'final' &&
            !r.forfeit &&
            !p.account,
          retryAvailable:
            r.phase === 'playing' &&
            r.secondChance &&
            !!ownEntry &&
            matched !== 4 &&
            !r.retried,
          ownOrder: ownEntry?.ids ?? [],
          ownCorrect: matched === null ? null : matched === 4,
          ownMatched: matched,
        };
        p.socket.emit(event, snapshot);
      }
  }
  function recordResult(r: Room, p: Player) {
    const account = p.account;
    if (!accounts || !account) return;
    const { runId, pack, topic, solo, winner } = r;
    const points = p.score;
    const save = (retry: boolean) => {
      try {
        accounts.record(
          runId,
          account,
          pack,
          topic,
          solo || !!r.ghost,
          r.ghost
            ? r.history.reduce(
                (n, h) =>
                  n +
                  h.results
                    .find((v) => v.id === p.id)!
                    .order.filter((id, i) => id === h.cards[i].id).length,
                0,
              )
            : points,
          !r.ghost && winner === p.id,
          r.daily ? 'daily' : r.ghost ? 'ghost' : solo ? 'solo' : 'duel',
          r.history.reduce(
            (ms, h) =>
              ms + (h.results.find((v) => v.id === p.id)?.time ?? timing.play),
            0,
          ),
          r.daily ? r.daily.day - 1 + Date.UTC(2025, 0, 1) / 86400000 : null,
        );
      } catch {
        if (retry) setTimeout(() => save(false), 1000).unref();
        else {
          console.error('Could not persist a completed match result');
          p.socket?.emit('game_error', {
            message:
              'Your match finished, but account progress could not be saved.',
          });
        }
      }
    };
    save(true);
  }
  function finishRound(r: Room) {
    if (r.phase !== 'playing') return;
    clearTimeout(r.timer);
    r.phase = 'results';
    const results = score(
      r.players.map((p) => p.id),
      r.entries,
      r.cards,
      r.round,
      r.solo,
      timing.play,
      bonusMax,
    );
    const humanTraces: Trace[] = [];
    for (const result of results) {
      const cards = r.cards as (EventRecord & { bankId: string })[];
      const sorted = [...cards].sort((a, b) => a.year - b.year);
      const correctSlots = cards.map(
        (c) => result.order[sorted.indexOf(c)] === c.id,
      );
      const trace = r.traces.get(result.id) ?? [];
      const attempt: Trace = {
        cards: cards.map((c) => c.bankId),
        order: result.order.map((id) => cards.findIndex((c) => c.id === id)),
        ms: result.time,
        hits: correctSlots.filter(Boolean).length,
        correctSlots,
      };
      trace.push(attempt);
      if (!r.ghost || result.id === r.players[0].id) humanTraces.push(attempt);
      r.traces.set(result.id, trace);
    }
    results.forEach((v) => {
      if (r.retried) v.points = Math.max(0, v.points - 1);
      r.players.find((p) => p.id === v.id)!.score += v.points;
    });
    const fact = r.cards[randomInt(4)];
    let handAccuracy: RoundResult['handAccuracy'];
    try {
      handAccuracy = handStats?.record(humanTraces);
    } catch (error) {
      console.error('Could not update anonymous reveal statistics', error);
    }
    r.history.push({
      round: r.round,
      results,
      handAccuracy,
      cards: [...r.cards]
        .sort((a, b) => a.year - b.year)
        .map(({ id, year, title }) => ({
          id,
          year,
          title,
          initialPosition: r.cards.findIndex((c) => c.id === id),
        })),
      fact: fact.fact,
      reportRef: accounts
        ? reportReference((fact as EventRecord & { bankId: string }).bankId)
        : undefined,
      source: fact.sourceUrl,
    });
    r.deadline = Date.now() + timing.reveal;
    send(r, 'round_ended');
    send(r, 'scores_updated');
    r.timer = setTimeout(() => {
      if (r.round === 5) {
        countEvent(accounts, 'run_completed');
        r.phase = 'final';
        r.winner = r.solo
          ? null
          : champion(
              r.players.map((p) => p.id),
              r.history,
            );
        r.players.forEach((p) => (p.ready = false));
        r.players.forEach((p) => recordResult(r, p));
        if (accounts)
          for (const p of r.players)
            if (p.socket || !r.ghost || p === r.players[0])
              remember(
                accounts,
                r.pack,
                r.topic,
                r.traces.get(p.id) ?? [],
                p.account,
                r.runId,
                !r.ghost,
              );
        if (r.ghost)
          console.info('ghost_match', {
            tier: r.ghost.tier,
            replay: !!r.ghost.replay,
            ghostWon: r.winner === r.players[1].id,
          });
        send(r, 'match_ended');
      } else countdown(r);
    }, timing.reveal);
  }
  function accept(r: Room, p: Player, ids: string[]) {
    const now = Date.now();
    if (
      r.phase !== 'playing' ||
      now >= r.deadline ||
      (r.entries.has(p.id) && (!r.secondChance || r.retried)) ||
      ids.some((id) => !r.cards.some((c) => c.id === id))
    )
      throw Error('That answer can no longer be accepted.');
    r.retried = r.entries.has(p.id);
    r.entries.set(p.id, { ids, time: now - r.start });
    send(r, 'submission_accepted');
    if (!r.solo) send(r, 'opponent_submitted');
    if (r.secondChance && !r.retried && matchedYears(ids, r.cards) < 4) return;
    if (r.entries.size === r.players.length) finishRound(r);
  }
  function countdown(r: Room) {
    if (r.round === 0) {
      countEvent(accounts, 'mode_started');
      r.runId = randomUUID();
      r.traces.clear();
      if (r.solo)
        r.players[0].account =
          accounts?.owner(r.players[0].socket?.request.headers.cookie) ?? null;
      else verifyDuel(r);
      r.previousBest =
        r.solo && r.players[0].account && accounts
          ? (accounts
              .progress(r.players[0].account)
              .bests.find((b) => b.pack === r.pack && b.topic === r.topic)
              ?.score ?? 0)
          : 0;
    }
    r.round++;
    r.retried = false;
    r.entries.clear();
    const keys = r.players.map((p) =>
      p.account ? 'user:' + p.account : 'device:' + p.key,
    );
    const recent = new Set(keys.flatMap((k) => recentlyDealt.get(k) ?? []));
    const replay = r.ghost?.replay?.[r.round - 1];
    const chosen = r.daily
      ? r.daily.hands[r.round - 1].map((c) => ({ ...c, id: randomUUID() }))
      : replay
        ? replay.cards.map((id) => ({
            ...r.pool.find((c) => c.id === id)!,
            bankId: id,
            id: randomUUID(),
          }))
        : draw(r.pool, r.used, r.round, recent);
    r.cards = chosen;
    if (process.env.NODE_ENV !== 'test')
      console.info('round_dealt', {
        pack: r.pack,
        topic: r.topic,
        round: r.round,
        span:
          Math.max(...chosen.map((c) => c.year)) -
          Math.min(...chosen.map((c) => c.year)),
      });
    for (const key of keys) {
      const previous = recentlyDealt.get(key) ?? [];
      recentlyDealt.delete(key);
      recentlyDealt.set(
        key,
        [...previous, ...chosen.map((c) => c.bankId)].slice(-40),
      );
    }
    if (recentlyDealt.size > 10000)
      recentlyDealt.delete(recentlyDealt.keys().next().value!);
    r.phase = 'countdown';
    r.start = Date.now() + timing.count;
    r.deadline = r.start + timing.play;
    send(r, 'countdown_started');
    r.timer = setTimeout(() => {
      r.phase = 'playing';
      send(r, 'round_started');
      if (r.ghost) {
        const answer = ghostAnswer(
          r.ghost,
          r.round,
          r.cards as (EventRecord & { bankId: string })[],
        );
        if (answer)
          r.ghostTimer = setTimeout(
            () => {
              if (r.phase === 'playing' && Date.now() < r.deadline)
                accept(r, r.players[1], answer.ids);
            },
            Math.min(timing.play - 1, (answer.ms * timing.play) / 40000),
          );
      }
      r.timer = setTimeout(
        () => finishRound(r),
        Math.max(0, r.deadline - Date.now()),
      );
    }, timing.count);
  }
  function player(name: string, key: string, socket: Peer): Player {
    return {
      id: randomUUID(),
      name,
      key,
      account: accounts?.owner(socket.request.headers.cookie) ?? null,
      socket,
      token: randomBytes(24).toString('hex'),
      ready: false,
      online: true,
      score: 0,
      locked: false,
    };
  }
  function join(r: Room, p: Player) {
    r.players.push(p);
    if (p.socket) {
      members.set(p.socket.id, r);
      p.socket.emit('room_created', { code: r.code, token: p.token });
    }
    send(r, 'player_joined');
  }
  function room(pack: Pack, topic: Topic, solo = false, quick = false) {
    const pool = topicPool(bank, pack, topic);
    if (new Set(pool.map((c) => c.year)).size < 20)
      throw Error(
        'This topic needs the full question pack. Try Random or check back shortly.',
      );
    let code = '';
    do {
      code = Array.from(
        { length: 6 },
        () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)],
      ).join('');
    } while (rooms.has(code));
    const r: Room = {
      code,
      pack,
      topic,
      traces: new Map(),
      quick,
      pool,
      solo,
      phase: 'lobby',
      players: [],
      round: 0,
      start: 0,
      deadline: 0,
      cards: [],
      used: new Set(),
      entries: new Map(),
      history: [],
      winner: null,
      forfeit: false,
      created: Date.now(),
      previousBest: 0,
      runId: '',
    };
    rooms.set(code, r);
    return r;
  }
  function depart(r: Room, p: Player) {
    clearTimeout(p.grace);
    if (p.socket) members.delete(p.socket.id);
    if (r.solo || r.ghost) {
      clean(r);
      return;
    }
    if (r.phase === 'lobby') {
      r.players = r.players.filter((x) => x !== p);
      r.players.forEach((x) => (x.ready = false));
    } else {
      p.online = false;
      p.socket = undefined;
      if (r.phase !== 'final') {
        clearTimeout(r.timer);
        r.phase = 'final';
        r.winner = r.players.find((x) => x !== p)!.id;
        r.forfeit = true;
      }
      p.token = '';
    }
    if (r.players.every((x) => !x.online)) clean(r);
    else send(r);
  }
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of rate) if (v.end < now) rate.delete(k);
    for (const [socket, entry] of queue)
      if (now - entry.joined > 600000) {
        unqueue(socket);
        socket.emit('game_error', {
          message: 'Search expired. You can start a fresh search.',
        });
      }
    for (const r of rooms.values())
      if (
        (r.phase === 'lobby' || r.phase === 'final') &&
        now - r.created > 3600000
      ) {
        r.players.forEach((p) =>
          p.socket?.emit('game_error', {
            message: 'Room expired.',
            expired: true,
          }),
        );
        clean(r);
      }
  }, 60000);
  sweep.unref();
  io.on('connection', (s) => {
    const key = keys.get(s.request) ?? s.id;
    function action<K extends keyof Commands>(
      event: K,
      fn: (v: z.output<(typeof schemas)[K]>) => void,
    ) {
      const handler = (raw: unknown) => {
        try {
          const bucket =
            event === 'create_room' || event === 'find_match'
              ? 'room'
              : 'action';
          const id = s.handshake.address + bucket;
          let limit = rate.get(id);
          if (!limit || limit.end < Date.now()) {
            limit = { n: 0, end: Date.now() + 10000 };
            rate.set(id, limit);
          }
          if (++limit.n > (bucket === 'room' ? 20 : 160))
            throw Error('Please give the switchboard a moment.');
          const v = schemas[event].safeParse(raw);
          if (!v.success)
            throw Error('Check your nickname, room code or selections.');
          fn(v.data as z.output<(typeof schemas)[K]>);
        } catch (err) {
          s.emit('game_error', {
            message:
              err instanceof Error
                ? err.message
                : 'Unable to complete request.',
            expired: event === 'reconnect_player',
          });
        }
      };
      // Socket.IO generic listener types cannot express the schema-to-event correlation.
      (s.on as (name: K, cb: (raw: unknown) => void) => void)(event, handler);
    }
    function idle() {
      if (members.has(s.id) || queue.has(s))
        throw Error('Leave your current room or queue first.');
    }
    function membership() {
      const r = members.get(s.id),
        p = r?.players.find((p) => p.socket === s);
      if (!r || !p) throw Error('Join a room first.');
      if (r.quick || p.account) verifySeat(p, s);
      return { r, p };
    }
    action(
      'create_room',
      ({ name, pack, topic, solo, daily, secondChance }) => {
        idle();
        if (secondChance && (!solo || daily))
          throw Error('Second chance is available in solo only.');
        const day = challengeDay();
        if (daily && !solo) throw Error('Daily Challenge is single player.');
        const owner = accounts?.owner(s.request.headers.cookie);
        const hands = daily
          ? dailyDeal(day, topicPool(bank, dailyPack(day), 'random'), accounts)
          : null;
        if (
          daily &&
          owner &&
          !accounts!.db
            .prepare('INSERT OR IGNORE INTO daily_attempts VALUES(?,?)')
            .run(day, owner).changes
        )
          throw Error(
            'You already started today’s challenge. Try again after midnight UTC.',
          );
        const r = room(
          daily ? dailyPack(day) : pack,
          daily ? 'random' : topic,
          solo,
        );
        r.secondChance = secondChance;
        if (hands) r.daily = { day, hands };
        join(r, player(name, key, s));
        if (solo) countdown(r);
      },
    );
    action('join_room', ({ code, name }) => {
      idle();
      const r = rooms.get(code);
      if (!r || r.quick || r.phase !== 'lobby' || r.players.length >= 2)
        throw Error('That room is full, expired or already playing.');
      const contestant = player(name, key, s);
      if (
        contestant.account &&
        r.players.some((p) => p.account === contestant.account)
      )
        throw Error('Use different accounts to play each other.');
      join(r, contestant);
    });
    action('find_match', ({ name, pack, topic }) => {
      idle();
      const account = requireAccount(s);
      if (new Set(topicPool(bank, pack, topic).map((c) => c.year)).size < 20)
        throw Error(
          'This topic needs the full question pack. Try Random or check back shortly.',
        );
      const match = [...queue].find(([other, v]) => {
        if (v.key === key || v.pack !== pack || v.topic !== topic) return false;
        const rival = accounts?.owner(other.request.headers.cookie);
        return !!rival && rival !== account;
      });
      if (!match) {
        queue.set(s, { name, key, pack, topic, joined: Date.now() });
        s.emit('queued');
        if (accounts && practiceEnabled())
          waits.set(
            s,
            setTimeout(() => {
              if (!queue.has(s)) return;
              unqueue(s);
              if (accounts.owner(s.request.headers.cookie) !== account) {
                s.emit('game_error', { message: 'Sign in again to search.' });
                return;
              }
              const r = room(pack, topic, false, true);
              r.ghost = chooseGhost(accounts, pack, topic, account, r.pool);
              join(r, player(name, key, s));
              const bot: Player = {
                id: randomUUID(),
                name: r.ghost.name,
                key: randomUUID(),
                account: null,
                token: '',
                ready: false,
                online: true,
                score: 0,
                locked: false,
              };
              join(r, bot);
              send(r, 'match_found');
              r.ghostTimer = setTimeout(
                () => {
                  bot.ready = true;
                  send(r);
                  if (
                    r.phase === 'lobby' &&
                    r.players[0].ready &&
                    r.players[0].online
                  ) {
                    try {
                      countdown(r);
                    } catch {
                      depart(r, r.players[0]);
                    }
                  }
                },
                randomInt(1000, 4001),
              );
            }, searchDelay()),
          );
        return;
      }
      const [other, v] = match;
      unqueue(other);
      const r = room(pack, topic, false, true);
      join(r, player(v.name, v.key, other));
      join(r, player(name, key, s));
      send(r, 'match_found');
    });
    action('cancel_matchmaking', () => {
      unqueue(s);
    });
    action('player_ready', () => {
      const { p, r } = membership();
      if (r.phase !== 'lobby') return;
      p.ready = true;
      send(r);
      if (r.players.length === 2 && r.players.every((x) => x.ready && x.online))
        countdown(r);
    });
    action('save_result', () => {
      const { r, p } = membership();
      if (
        r.solo ||
        r.quick ||
        r.forfeit ||
        r.phase !== 'final' ||
        r.history.length !== 5 ||
        p.account
      )
        throw Error('No unsaved private result.');
      const owner = requireAccount(s);
      if (r.players.some((other) => other.account === owner))
        throw Error('Use your own account.');
      p.account = owner;
      recordResult(r, p);
      send(r);
      s.emit('result_saved');
    });
    action('keep_answer', ({ round }) => {
      const { p, r } = membership();
      if (
        !r.secondChance ||
        r.phase !== 'playing' ||
        round !== r.round ||
        !r.entries.has(p.id)
      )
        throw Error('No answer to keep.');
      finishRound(r);
    });
    action('submit_answer', ({ ids, round }) => {
      const { p, r } = membership();
      if (round !== r.round) throw Error('Round changed.');
      accept(r, p, ids);
    });
    action('request_rematch', () => {
      const { p, r } = membership();
      if (r.phase !== 'final' || r.players.some((x) => !x.online))
        throw Error('Both players must be here for a rematch.');
      if (r.daily) throw Error('The next challenge starts at midnight UTC.');
      verifyDuel(r);
      if (r.ghost && accounts && p.account) {
        r.players[1].ready = true;
        r.ghost = chooseGhost(accounts, r.pack, r.topic, p.account, r.pool);
        r.players[1].name = r.ghost.name;
      }
      p.ready = true;
      if (r.players.every((x) => x.ready)) {
        r.history = [];
        r.used.clear();
        r.round = 0;
        r.winner = null;
        r.forfeit = false;
        r.players.forEach((x) => (x.score = 0));
        countdown(r);
      } else send(r);
    });
    action('return_to_lobby', () => {
      const { r, p } = membership();
      if (r.phase !== 'final' || !r.forfeit || r.winner !== p.id)
        throw Error('Finish the match first.');
      r.players = [p];
      r.phase = 'lobby';
      r.created = Date.now();
      r.round = 0;
      r.history = [];
      r.cards = [];
      r.used.clear();
      r.entries.clear();
      r.forfeit = false;
      r.winner = null;
      p.score = 0;
      p.ready = false;
      send(r);
    });
    action('leave_room', () => {
      unqueue(s);
      const r = members.get(s.id);
      if (r) depart(r, r.players.find((p) => p.socket === s)!);
    });
    action('reconnect_player', ({ token, code }) => {
      idle();
      const r = rooms.get(code),
        p = r?.players.find((p) => p.token === token);
      if (!r || !p) throw Error('Your previous seat has expired.');
      if (r.quick || p.account) verifySeat(p, s);
      else if (
        p.account &&
        accounts?.owner(s.request.headers.cookie) !== p.account
      )
        throw Error('Sign in to resume this saved run.');
      if (p.socket && p.online) {
        throw Error('This seat is open in another tab.');
      }
      clearTimeout(p.grace);
      p.online = true;
      p.socket = s;
      members.set(s.id, r);
      send(r);
      if (
        r.phase === 'lobby' &&
        r.players.length === 2 &&
        r.players.every((x) => x.online && x.ready)
      )
        countdown(r);
    });
    s.on('disconnect', () => {
      unqueue(s);
      const r = members.get(s.id);
      if (!r) return;
      const p = r.players.find((x) => x.socket === s)!;
      members.delete(s.id);
      p.online = false;
      p.socket = undefined;
      send(r, 'player_disconnected');
      p.grace = setTimeout(() => depart(r, p), timing.grace);
    });
  });
  return {
    io,
    close: async () => {
      clearInterval(sweep);
      for (const peer of waits.keys()) unqueue(peer);
      for (const r of rooms.values()) clean(r);
      await io.close();
    },
  };
}
