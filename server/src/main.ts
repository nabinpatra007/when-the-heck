import { catalog } from './catalog';
import { requestLog, analyticsRoutes } from './analytics';
import { reportRoutes } from './reports';
import { publicOrigins } from './origins';
import express from 'express';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Accounts, accountRoutes } from './accounts';
import { attachGame } from './rooms';
if (process.loadEnvFile) {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
const app = express();
app.disable('x-powered-by');
const http = createServer(app);
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const hosted =
  !!process.env.RAILWAY_ENVIRONMENT_ID || process.env.NODE_ENV === 'production';
const accountFile =
  process.env.ACCOUNT_DB_PATH ||
  (volume
    ? path.join(volume, 'accounts.sqlite')
    : hosted
      ? null
      : '.local-data/accounts.sqlite');
const accounts = accountFile ? new Accounts(accountFile) : null;
if (process.env.RAILWAY_ENVIRONMENT_ID) app.set('trust proxy', 1);
const play = Number(process.env.ROUND_MS ?? 40000);
if (!Number.isInteger(play) || play < 1000 || play > 120000)
  throw Error('ROUND_MS must be between 1000 and 120000');
const bank = catalog(app, volume);
attachGame(
  http,
  bank,
  {
    play,
    count: 3000,
    reveal: 5000,
    grace: 30000,
  },
  accounts,
);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(requestLog);
app.use('/api/metric', analyticsRoutes(accounts));
app.use('/report', reportRoutes(accounts));
app.use('/api/account', accountRoutes(accounts));

app.get('/health', (_req, res) =>
  res.json({ ok: true, bankReady: bank.length > 0 }),
);
if (process.argv[1]?.endsWith('.ts')) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: { server: http },
      fs: {
        strict: true,
        allow: [
          path.resolve('client'),
          path.resolve('shared'),
          path.resolve('node_modules'),
        ],
        deny: ['**/server/**', '**/.env*', '**/.git/**'],
      },
    },
  });
  app.get('/about', (_req, res) =>
    res.sendFile(path.resolve('client/public/about.html')),
  );
  app.use(vite.middlewares);
} else {
  app.use((_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    next();
  });
  const directory = path.resolve('dist/client');
  const origin = publicOrigins()[0] ?? 'https://whentheheck.online';
  const page = readFileSync(
    path.join(directory, 'index.html'),
    'utf8',
  ).replaceAll('https://whentheheck.online/', origin + '/');
  if (process.env.CANONICAL_REDIRECT === 'true')
    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        req.accepts('html') &&
        ['/', '/index.html', '/about'].includes(req.path) &&
        req.get('host') !== new URL(origin).host
      )
        res.redirect(308, origin + req.originalUrl);
      else next();
    });
  app.get('/about', (_req, res) =>
    res.sendFile(path.resolve('client/public/about.html')),
  );
  app.get(['/', '/index.html'], (_req, res) => res.type('html').send(page));
  app.use(express.static(directory, { index: false }));
  app.get('/{*path}', (_req, res) => res.type('html').send(page));
}
const portFlag = process.argv.indexOf('--port');
const port = Number(
  process.env.PORT ?? (portFlag >= 0 ? process.argv[portFlag + 1] : 3000),
);
http.listen(port, '0.0.0.0', () =>
  console.log('When the Heck?! is on air on port', port),
);
