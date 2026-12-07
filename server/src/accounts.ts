import { countEvent } from './analytics';
import { allowsOrigin, secureCookies } from './origins';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Pack } from '../../shared/game';
import type { Topic } from '../../shared/topics';
import type {
  AccountProgress,
  Ranking,
  Leaderboard,
} from '../../shared/account';

const sessionAge = 30 * 86400 * 1000;
const credentials = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_]{3,24}$/),
    password: z.string().min(12).max(128),
  })
  .strict();
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
function sessionKey(cookie = '') {
  const token = /(?:^|;\s*)wth_session=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1];
  return token ? digest(token) : '';
}
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, result) => (err ? reject(err) : resolve(result)),
    ),
  );
}

export class Accounts {
  readonly db: DatabaseSync;
  constructor(file: string) {
    if (file !== ':memory:')
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=3000;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS metrics(day INTEGER,event TEXT,count INTEGER,PRIMARY KEY(day,event));
      CREATE TABLE IF NOT EXISTS daily_deals(day INTEGER PRIMARY KEY,deal TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS daily_attempts(day INTEGER NOT NULL,user INTEGER NOT NULL REFERENCES users(id),PRIMARY KEY(day,user));
      CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
      CREATE TABLE IF NOT EXISTS results(run TEXT NOT NULL, user INTEGER NOT NULL REFERENCES users(id), pack TEXT NOT NULL, topic TEXT NOT NULL, solo INTEGER NOT NULL, score INTEGER NOT NULL, won INTEGER NOT NULL, PRIMARY KEY(run,user));
      CREATE INDEX IF NOT EXISTS results_by_user ON results(user,solo,pack,topic);
    `);
    // Earlier results have no completion date. Keep their scores without guessing a streak day.
    if (
      !this.db
        .prepare('PRAGMA table_info(results)')
        .all()
        .some((column) => column.name === 'completedDay')
    )
      this.db.exec('ALTER TABLE results ADD COLUMN completedDay INTEGER');
    if (
      !this.db
        .prepare('PRAGMA table_info(results)')
        .all()
        .some((c) => c.name === 'kind')
    )
      this.db.exec(
        "ALTER TABLE results ADD COLUMN kind TEXT; UPDATE results SET kind=CASE WHEN solo=1 THEN 'solo' ELSE 'duel' END",
      );
    this.db.exec(
      'CREATE INDEX IF NOT EXISTS results_by_day ON results(user,completedDay)',
    );
    for (const column of ['totalMs', 'challengeDate'])
      if (
        !this.db
          .prepare('PRAGMA table_info(results)')
          .all()
          .some((c) => c.name === column)
      )
        this.db.exec('ALTER TABLE results ADD COLUMN ' + column + ' INTEGER');
  }
  leaderboard(
    user: number,
    pack: Pack,
    period: 'daily' | 'weekly',
    now = Date.now(),
  ): Leaderboard {
    const today = Math.floor(now / 86400000);
    const start = period === 'daily' ? today : today - ((today + 3) % 7);
    const eligible =
      period === 'daily' ? "kind='daily'" : "kind IN ('daily','solo')";
    const rows = this.db
      .prepare(
        `WITH eligible AS (
    SELECT user,score,totalMs AS ms,ROW_NUMBER() OVER(PARTITION BY user ORDER BY score DESC,totalMs IS NULL,totalMs,rowid) AS pick
    FROM results WHERE pack=? AND COALESCE(challengeDate,completedDay) BETWEEN ? AND ? AND ${eligible}),
    ranked AS (SELECT user,score,ms,RANK() OVER(ORDER BY score DESC,ms IS NULL,ms) AS rank FROM eligible WHERE pick=1),
    listed AS (SELECT ranked.*,users.username,ROW_NUMBER() OVER(ORDER BY rank,users.username) AS pos FROM ranked JOIN users ON users.id=user)
    SELECT username,score,ms,rank,pos,user FROM listed WHERE pos<=20 OR user=? ORDER BY pos`,
      )
      .all(pack, start, today, user);
    const view = (r: (typeof rows)[number]): Ranking => ({
      rank: Number(r.rank),
      score: Number(r.score),
      ms: r.ms === null ? null : Number(r.ms),
      username: String(r.username),
    });
    const own = rows.find((r) => r.user === user);
    return {
      top: rows.filter((r) => Number(r.pos) <= 20).map(view),
      own: own ? view(own) : null,
    };
  }
  owner(cookie?: string) {
    const row = this.db
      .prepare('SELECT user FROM sessions WHERE key=? AND expires>?')
      .get(sessionKey(cookie), Date.now());
    return row ? Number(row.user) : null;
  }
  progress(id: number): AccountProgress {
    const name = this.db
      .prepare('SELECT username FROM users WHERE id=?')
      .get(id)!;
    const totals = this.db
      .prepare(
        'SELECT COUNT(*) AS played, COALESCE(SUM(solo),0) AS solo, COALESCE(SUM(won),0) AS wins FROM results WHERE user=?',
      )
      .get(id)!;
    const days = this.db
      .prepare(
        'SELECT DISTINCT completedDay FROM results WHERE user=? AND completedDay IS NOT NULL ORDER BY completedDay',
      )
      .all(id);
    let lastDay = -Infinity,
      currentStreak = 0,
      longestStreak = 0;
    for (const row of days) {
      const day = Number(row.completedDay);
      currentStreak = day === lastDay + 1 ? currentStreak + 1 : 1;
      longestStreak = Math.max(longestStreak, currentStreak);
      lastDay = day;
    }
    if (lastDay < Math.floor(Date.now() / 86400000) - 1) currentStreak = 0;
    return {
      currentStreak,
      longestStreak,
      username: String(name.username),
      soloRuns: Number(totals.solo),
      duels: Number(totals.played) - Number(totals.solo),
      wins: Number(totals.wins),
      bests: this.db
        .prepare(
          'SELECT pack,topic,MAX(score) AS score FROM results WHERE user=? AND solo=1 GROUP BY pack,topic ORDER BY pack,topic',
        )
        .all(id) as AccountProgress['bests'],
    };
  }
  record(
    run: string,
    id: number,
    pack: Pack,
    topic: Topic,
    solo: boolean,
    score: number,
    won: boolean,
    kind = solo ? 'solo' : 'duel',
    totalMs: number | null = null,
    challengeDate: number | null = null,
  ) {
    this.db
      .prepare(
        'INSERT OR IGNORE INTO results(run,user,pack,topic,solo,score,won,completedDay,kind,totalMs,challengeDate) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        run,
        id,
        pack,
        topic,
        Number(solo),
        score,
        Number(won),
        Math.floor(Date.now() / 86400000),
        kind,
        totalMs,
        challengeDate,
      );
  }
}

export function accountRoutes(store: Accounts | null) {
  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.get('/leaderboard', (req, res) => {
    const id = store?.owner(req.headers.cookie);
    if (!store || !id) {
      res.status(401).json({ error: 'Sign in to see the leaderboard.' });
      return;
    }
    const { pack, period } = req.query;
    if (
      (pack !== 'india' && pack !== 'world') ||
      (period !== 'daily' && period !== 'weekly')
    ) {
      res.status(400).json({ error: 'Choose a region and period.' });
      return;
    }
    res.json(store.leaderboard(id, pack, period));
  });
  api.get('/', (req, res) => {
    const id = store?.owner(req.headers.cookie);
    res.json({
      available: !!store,
      account: store && id ? store.progress(id) : null,
    });
  });
  api.use(
    (req, res, next) => {
      if (!store) {
        res
          .status(503)
          .json({ error: 'Account storage is currently unavailable.' });
        return;
      }
      const origin = req.get('origin');
      if (
        !req.is('application/json') ||
        !allowsOrigin(origin, req.get('host'))
      ) {
        res
          .status(403)
          .json({ error: 'Open the game to manage your account.' });
        return;
      }
      next();
    },
    express.json({ limit: '2kb' }),
  );
  // A short per-address window and a worker cap bound password hashing costs.
  const attempts = new Map<string, { count: number; until: number }>();
  let hashing = 0;
  let nextSweep = 0;
  const options = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: secureCookies(),
  };
  api.post('/logout', (req, res) => {
    store!.db
      .prepare('DELETE FROM sessions WHERE key=?')
      .run(sessionKey(req.headers.cookie));
    res.clearCookie('wth_session', options).json({ ok: true });
  });
  api.post(['/signup', '/login', '/delete'], async (req, res) => {
    const input = credentials.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({
        error:
          'Use 3–24 letters, digits or underscores for your username and a password of 12–128 characters.',
      });
      return;
    }
    const addr = req.ip ?? 'unknown',
      now = Date.now();
    if (now >= nextSweep) {
      for (const [key, v] of attempts) if (v.until <= now) attempts.delete(key);
      nextSweep = now + 60000;
    }
    const limit = attempts.get(addr);
    const bucket =
      limit && limit.until > now ? limit : { count: 0, until: now + 60000 };
    attempts.set(addr, bucket);
    if (++bucket.count > 15 || hashing >= 4) {
      res
        .status(429)
        .json({ error: 'Too many attempts. Try again in a minute.' });
      return;
    }
    const { username, password } = input.data;
    const signup = req.path === '/signup';
    hashing++;
    try {
      const db = store!.db;
      const user = signup
        ? undefined
        : db
            .prepare('SELECT id,salt,hash FROM users WHERE username=?')
            .get(username);
      const salt = user ? String(user.salt) : randomBytes(16).toString('hex');
      const hash = await derive(password, salt);
      if (
        !signup &&
        (!user || !timingSafeEqual(hash, Buffer.from(String(user.hash), 'hex')))
      ) {
        res.status(401).json({ error: 'Check your username and password.' });
        return;
      }
      const token = randomBytes(32).toString('hex');
      db.exec('BEGIN IMMEDIATE');
      try {
        let id = Number(user?.id);
        if (req.path === '/delete') {
          if (store!.owner(req.headers.cookie) !== id) {
            db.exec('ROLLBACK');
            res.status(401).json({ error: 'Sign in to delete this account.' });
            return;
          }
          for (const table of [
            'daily_attempts',
            'results',
            'sessions',
            'recent_hands',
          ]) {
            if (
              db
                .prepare(
                  "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                )
                .get(table)
            )
              db.prepare('DELETE FROM ' + table + ' WHERE user=?').run(id);
          }
          db.prepare('DELETE FROM users WHERE id=?').run(id);
          db.exec('COMMIT');
          res.clearCookie('wth_session', options).json({ ok: true });
          return;
        }
        if (signup) {
          const created = db
            .prepare(
              'INSERT INTO users(id,username,salt,hash) VALUES(?,?,?,?) ON CONFLICT(username) DO NOTHING',
            )
            .run(
              randomBytes(6).readUIntBE(0, 6),
              username,
              salt,
              hash.toString('hex'),
            );
          if (!created.changes) {
            db.exec('ROLLBACK');
            res.status(409).json({ error: 'That username is taken.' });
            return;
          }
          id = Number(created.lastInsertRowid);
        }
        db.prepare('DELETE FROM sessions WHERE expires<=? OR key=?').run(
          now,
          sessionKey(req.headers.cookie),
        );
        db.prepare('INSERT INTO sessions(key,user,expires) VALUES(?,?,?)').run(
          digest(token),
          id,
          now + sessionAge,
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      if (signup) countEvent(store, 'signup_completed');
      res
        .cookie('wth_session', token, { ...options, maxAge: sessionAge })
        .status(signup ? 201 : 200)
        .json({ ok: true });
    } finally {
      hashing--;
    }
  });
  api.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) return next(err);
      res
        .status(503)
        .json({ error: 'Unable to update your account. Please try again.' });
    },
  );
  return api;
}
