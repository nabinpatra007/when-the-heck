import { expect, it } from 'vitest';
import { publicOrigins, allowsOrigin } from '../server/src/origins';
it('accepts the two configured hosts and rejects other origins', () => {
  const allowed = publicOrigins(
    'https://whentheheck.online, https://when-the-heck-production.up.railway.app',
  );
  for (const o of allowed) expect(allowsOrigin(o, 'other', allowed)).toBe(true);
  expect(allowsOrigin('https://other.example', 'other.example', allowed)).toBe(
    false,
  );
  expect(allowsOrigin('http://localhost:3000', 'localhost:3000', [])).toBe(
    true,
  );
});
