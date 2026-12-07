import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Accounts } from './accounts';
import { allowsOrigin } from './origins';
const refs = new Map<string, { card: string; expires: number }>();
const quota = new Map<string, { count: number; until: number }>();
function remember<K, V>(map: Map<K, V>, key: K, value: V, cap: number) {
  if (map.size >= cap) map.delete(map.keys().next().value!);
  map.set(key, value);
}
export function reportReference(card: string) {
  const ref = randomUUID();
  remember(refs, ref, { card, expires: Date.now() + 86400000 }, 10000);
  return ref;
}
export function reportRoutes(store: Accounts | null) {
  const api = express.Router();
  store?.db.exec(
    'CREATE TABLE IF NOT EXISTS card_reports(card TEXT NOT NULL,note TEXT NOT NULL,day INTEGER NOT NULL)',
  );
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.get('/:ref', (req, res) => {
    const ticket = refs.get(req.params.ref);
    if (!ticket || ticket.expires < Date.now()) {
      res.status(410).send('This report link has expired.');
      return;
    }
    res
      .type('html')
      .send(
        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report a mistake · When the Heck?!</title><body style="max-width:36rem;margin:2rem auto;padding:1rem;background:#f5e6c8;color:#24211d;font:18px system-ui"><h1>Report a mistake</h1><form method="post"><label>What needs correcting?<br><textarea name="note" required maxlength="400" rows="5" style="width:100%"></textarea></label><p>Tell us which detail or source to check. Leave out personal information.</p><button>Send report</button></form></body></html>',
      );
  });
  api.post(
    '/:ref',
    express.urlencoded({ extended: false, limit: '2kb' }),
    (req, res) => {
      const ticket = refs.get(req.params.ref);
      if (!ticket || ticket.expires < Date.now()) {
        res.status(410).send('This report link has expired.');
        return;
      }
      if (!allowsOrigin(req.get('origin'), req.get('host'))) {
        res.sendStatus(403);
        return;
      }
      if (!store) {
        res.status(503).send('Reporting is unavailable.');
        return;
      }
      const note =
        typeof req.body?.note === 'string' ? req.body.note.trim() : '';
      if (!note || note.length > 400) {
        res.status(400).send('Describe the issue in 1–400 characters.');
        return;
      }
      const key = req.ip ?? '',
        now = Date.now();
      let window = quota.get(key);
      if (!window || window.until < now) {
        window = { count: 0, until: now + 3600000 };
        remember(quota, key, window, 4096);
      }
      if (window.count >= 5) {
        res.status(429).send('Please try again in an hour.');
        return;
      }
      store.db
        .prepare('INSERT INTO card_reports VALUES(?,?,?)')
        .run(ticket.card, note, Math.floor(now / 86400000));
      refs.delete(req.params.ref);
      window.count++;
      res.send(
        'Thanks. Your correction was saved for review. You can close this tab.',
      );
    },
  );
  return api;
}
