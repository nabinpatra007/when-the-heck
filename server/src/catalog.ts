import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { EventRecord } from '../../shared/game';
// Only the exact, pre-reviewed release file can be installed. The route never reads a file back.
const releaseDigest =
  '20a9aa42f344c9a9694ad439cae77501a1b1a8965f8c7ca86b0a35abcc04f6fd';
const sample = 'server/data/events.json';
export function catalog(app: express.Express, volume: string | undefined) {
  const file =
    process.env.EVENTS_PATH ||
    (volume ? path.join(volume, 'events.json') : sample);
  const rows: EventRecord[] = [];
  function load(filename: string) {
    if (filename !== sample)
      execFileSync(
        process.execPath,
        ['scripts/validate-events.mjs', filename],
        { stdio: 'pipe' },
      );
    const records = JSON.parse(readFileSync(filename, 'utf8')) as EventRecord[];
    rows.splice(0, rows.length, ...records);
  }
  if (existsSync(file)) load(file);
  else if (!volume) throw Error('EVENTS_PATH does not exist');
  if (volume && file === path.join(volume, 'events.json')) {
    app.post(
      '/internal/provision-events',
      express.raw({ type: 'application/octet-stream', limit: '2mb' }),
      (req, res) => {
        if (
          !Buffer.isBuffer(req.body) ||
          createHash('sha256').update(req.body).digest('hex') !== releaseDigest
        ) {
          res.sendStatus(403);
          return;
        }
        const tmp = file + '.' + randomUUID();
        try {
          writeFileSync(tmp, req.body, { flag: 'wx', mode: 0o600 });
          execFileSync(process.execPath, ['scripts/validate-events.mjs', tmp], {
            stdio: 'pipe',
          });
          const records = JSON.parse(
            req.body.toString('utf8'),
          ) as EventRecord[];
          renameSync(tmp, file);
          rows.splice(0, rows.length, ...records);
          res.sendStatus(204);
        } finally {
          if (existsSync(tmp)) unlinkSync(tmp);
        }
      },
    );
  }
  return rows;
}
