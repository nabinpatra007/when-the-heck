import express from 'express';
import { it, expect, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { Accounts } from '../server/src/accounts';
import { reportReference, reportRoutes } from '../server/src/reports';
import {
  analyticsRoutes,
  countEvent,
  requestLog,
} from '../server/src/analytics';
it('accepts one correction per opaque reference and caps reports per hour', async () => {
  const db = new Accounts(':memory:'),
    app = express();
  app.use('/report', reportRoutes(db));
  app.use(requestLog);
  app.use('/metric', analyticsRoutes(db));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((done) => server.once('listening', done));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const post = (ref: string) =>
    fetch(origin + '/report/' + ref, {
      method: 'POST',
      headers: { origin },
      body: new URLSearchParams({ note: 'Please check the source.' }),
    });
  try {
    for (let i = 0; i < 5; i++) {
      const ref = reportReference('hidden-bank-id');
      const response = await fetch(origin + '/report/' + ref);
      expect(await response.text()).not.toContain('hidden-bank-id');
      expect((await post(ref)).status).toBe(200);
      expect((await post(ref)).status).toBe(410);
    }
    expect((await post(reportReference('another-private-id'))).status).toBe(
      429,
    );
    expect(
      db.db.prepare('SELECT COUNT(*) AS n FROM card_reports').get()?.n,
    ).toBe(5);
    vi.stubEnv('ANALYTICS_ENABLED', 'false');
    countEvent(db, 'mode_started');
    expect(db.db.prepare('SELECT COUNT(*) AS n FROM metrics').get()?.n).toBe(0);
    vi.stubEnv('ANALYTICS_ENABLED', 'true');
    const visit = await fetch(origin + '/metric/visit', {
      method: 'POST',
      headers: { origin },
    });
    expect(visit.headers.get('X-Request-ID')).toMatch(/^[a-f0-9-]{36}$/);
    expect(db.db.prepare('SELECT * FROM metrics').get()).toEqual({
      day: Math.floor(Date.now() / 86400000),
      event: 'visit',
      count: 1,
    });
  } finally {
    vi.unstubAllEnvs();
    server.close();
    db.db.close();
  }
});
