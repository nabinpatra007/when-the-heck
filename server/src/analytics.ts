import type { Accounts } from './accounts';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { allowsOrigin } from './origins';
type Metric =
  | 'visit'
  | 'mode_started'
  | 'run_completed'
  | 'share_clicked'
  | 'signup_completed';

export function countEvent(store: Accounts | null, event: Metric) {
  if (
    !store ||
    (process.env.ANALYTICS_ENABLED ??
      String(!!process.env.RAILWAY_ENVIRONMENT_ID)) !== 'true'
  )
    return;
  try {
    store.db
      .prepare(
        'INSERT INTO metrics(day,event,count) VALUES(?,?,1) ON CONFLICT(day,event) DO UPDATE SET count=count+1',
      )
      .run(Math.floor(Date.now() / 86400000), event);
  } catch {
    console.error('Aggregate metric unavailable');
  }
}
export const requestLog: express.RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.set('X-Request-ID', id);
  res.on('finish', () => {
    if (res.statusCode >= 500)
      console.error('http_error', { id, status: res.statusCode });
  });
  next();
};
export function analyticsRoutes(store: Accounts | null) {
  const api = express.Router();
  let minute = -1,
    received = 0;
  api.post('/:event', (req, res) => {
    const event = req.params.event;
    if (
      !['visit', 'share_clicked'].includes(event) ||
      !allowsOrigin(req.get('origin'), req.get('host'))
    ) {
      res.sendStatus(400);
      return;
    }
    const now = Math.floor(Date.now() / 60000);
    if (minute !== now) {
      received = 0;
      minute = now;
    }
    if (++received <= 3000) countEvent(store, event as Metric);
    res.sendStatus(204);
  });
  return api;
}
