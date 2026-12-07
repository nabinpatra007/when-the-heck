import { test, expect, type BrowserContext } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import type { EventRecord } from '../shared/game';
const bank: EventRecord[] = JSON.parse(
  readFileSync(
    process.env.EVENTS_PATH || '.local-data/test-events.json',
    'utf8',
  ),
);
async function register(context: BrowserContext, baseURL: string) {
  const response = await context.request.post(baseURL + '/api/account/signup', {
    data: {
      username: 'p_' + crypto.randomUUID().slice(0, 8),
      password: 'test game passphrase',
    },
  });
  expect(response.status()).toBe(201);
}
test('two independent contestants finish a full match on mobile and desktop', async ({
  browser,
  baseURL,
}) => {
  const m = await browser.newContext({
      viewport: { width: 360, height: 740 },
      isMobile: true,
      hasTouch: true,
    }),
    d = await browser.newContext();
  const a = await m.newPage(),
    b = await d.newPage();
  const failures: string[] = [];
  for (const p of [a, b])
    p.on('pageerror', (err) => failures.push(err.message));

  await a.goto(baseURL!);
  await a
    .getByRole('button', { name: 'Historical Events', exact: true })
    .click();
  await a.getByRole('button', { name: /Beat Your Buddy/ }).click();
  await a.getByLabel('Contestant nickname').fill('Anita');
  await a.getByRole('button', { name: 'Create room →' }).click();
  const room = await a.locator('.roomcode').innerText();
  await b.goto(baseURL + '/?room=' + room);
  await b.getByLabel('Contestant nickname').fill('Sam');
  await b.getByRole('button', { name: 'Join room →' }).click();
  await a.getByRole('button', { name: /I’m ready/ }).click();
  await b.getByRole('button', { name: /I’m ready/ }).click();
  for (let r = 1; r <= 5; r++) {
    await expect(a.locator('.event')).toHaveCount(4, { timeout: 12000 });
    await expect(b.locator('.event')).toHaveCount(4);
    for (const page of [a, b]) {
      await expect(page.getByRole('progressbar')).toHaveAttribute(
        'aria-valuemax',
        '40',
      );
    }
    const names = await a.locator('.event strong').allTextContents();
    expect(names).toEqual(await b.locator('.event strong').allTextContents());
    await expect(a.locator('.gameTop')).toContainText('Historical Events');
    await expect(b.locator('.gameTop')).toContainText('Historical Events');
    const ordered = names
      .map((name, i) => ({ i, year: bank.find((e) => e.title === name)!.year }))
      .sort((a, b) => a.year - b.year);
    if (r === 1) {
      await expect(a.locator('.round-bezel')).toHaveCSS('position', 'fixed');
      await expect(b.locator('.round-bezel')).toHaveCSS('position', 'absolute');
      expect(
        await a.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (await a.getByRole('button', { name: 'Lock it in!' }).boundingBox())!.y,
      ).toBeLessThan(690);
      await expect(
        a.getByRole('button', { name: 'Lock it in!' }),
      ).toBeDisabled();
      await b.locator('.year-chip').nth(0).dragTo(b.locator('.event').nth(1));
      await expect(b.locator('.year-slot').nth(1)).toHaveText(
        String(ordered[0].year),
      );
      await b.keyboard.press('Backspace');
      await expect(b.locator('.year-slot').nth(1)).toHaveText('Year');
      await b.keyboard.press('1');
      await b.keyboard.press('a');
      await b.keyboard.press('Escape');
      await expect(b.locator('.selected')).toHaveCount(0);
    }
    await expect(a.locator('.year-chip')).toHaveText(
      ordered.map((x) => String(x.year)),
    );
    const assignment = r === 2 ? [3, 2, 1, 0] : r === 3 ? [1, 0, 2, 3] : [0, 1, 2, 3];
    const verdict = r === 2 ? 'No matches' : r === 3 ? 'Half right!' : 'Perfect!';
    for (let slot = 0; slot < 4; slot++) {
      await a.locator('.year-chip').nth(slot).tap();
      await a
        .locator('.event')
        .nth(ordered[assignment[slot]].i)
        .tap();
      await b.keyboard.press(String(slot + 1));
      await b.keyboard.press('abcd'[ordered[slot].i]);
    }
    await a.getByRole('button', { name: 'Lock it in!' }).click();
    await expect(a.locator('.spotlight .verdict')).toContainText(
      verdict,
    );
    const centered = await a.locator('.spotlight .verdict').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return (
        Math.abs(box.x + box.width / 2 - innerWidth / 2) < 2 &&
        Math.abs(box.y + box.height / 2 - innerHeight / 2) < 2
      );
    });
    expect(centered).toBe(true);
    await expect(b.locator('.verdict')).toHaveCount(0);
    await b.getByRole('button', { name: 'Lock it in!' }).focus();
    await b.keyboard.press('Enter');
    await expect(a.locator('.round-verdict')).toContainText(
      verdict,
    );
    await expect(b.locator('.round-verdict')).toContainText('Perfect!');
    await expect(a.locator('.timeline li')).toHaveCount(4);
    await expect(
      a
        .locator('.timeline .placement')
        .filter({ hasText: r === 2 ? 'You · × Incorrect' : 'You · ✓ Correct' }),
    ).toHaveCount(r === 3 ? 2 : 4);
    if (r === 3) {
      const partial = a.locator('.answers > div').filter({ hasText: 'Anita' });
      await expect(partial).toContainText('Partial credit · +2 pts');
      await expect(partial).not.toContainText('speed');
    }
    await expect(b.locator('.timeline li')).toHaveCount(4);
    if (r === 2)
      await expect(b.locator('.answers')).toContainText('10 base + 3 speed');
    if (r === 5)
      await expect(a.locator('.answers')).toContainText('20 base + 6 speed');
  }
  await expect(a.locator('.final')).toBeVisible({ timeout: 10000 });
  await expect(b.locator('.final')).toBeVisible();
  await expect(a.locator('.final tbody tr')).toHaveCount(7);
  for (const [page, name] of [
    [a, 'Anita'],
    [b, 'Sam'],
  ] as const) {
    const won = (await page.locator('.final h2').innerText()).includes(
      name + ' wins',
    );
    await expect(page.locator('.final h1')).toHaveText(
      won ? /History legend|You won/i : /Down to the wire|Your rematch awaits/i,
    );
  }
  expect(failures).toEqual([]);
  await m.close();
  await d.close();
});
test('tutorial, solo start, sound preference and refresh', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByLabel('Nickname', { exact: true }).fill('Riya');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Mute sound' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Unmute sound' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.getByRole('button', { name: /How to play/ }).click();
  for (const [slot, i] of [3, 1, 2, 0].entries()) {
    await page.locator('.year-chip').nth(slot).click();
    await page.locator('.event').nth(i).click();
  }
  await page.getByRole('button', { name: 'Lock it in!' }).click();
  await expect(page.locator('dialog .verdict')).toContainText('Perfect!');
  await expect(page.locator('dialog .verdict')).toHaveCSS(
    'animation-name',
    'none',
  );
  await expect(page.locator('dialog .spotlight')).toHaveCount(0);
  await page.getByRole('button', { name: 'Got it!' }).click();
  await page.getByRole('button', { name: /Single Player/ }).click();
  await expect(page.getByLabel('Contestant nickname')).toHaveValue('Riya');
  await expect(page.locator('button.how')).toHaveCount(0);
  await page.getByRole('button', { name: /Start solo run/ }).click();
  await expect(page.locator('.event')).toHaveCount(4);
  const card = page.locator('.event').first();
  const statement = card.locator('strong');
  await expect(statement).toHaveCSS('color', 'rgb(252, 243, 218)');
  await page.locator('.year-chip').first().click();
  await card.click();
  await expect(card).toHaveClass(/selected/);
  await expect(statement).toHaveCSS('color', 'rgb(252, 243, 218)');
  await expect(card.locator('.year-slot')).toHaveCSS(
    'color',
    'rgb(36, 33, 29)',
  );
  await expect(page.locator('button.how')).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: /Leave run/ })).toBeVisible();
  await expect(page.getByText(/Guest run · Sign in/)).toBeVisible();
  await expect(page.locator('.menu-best')).toHaveCount(0);
  const hand = await page.locator('.event strong').allTextContents();
  await page.getByRole('button', { name: 'Unmute sound' }).click();
  await page.getByRole('button', { name: 'Unmute music' }).click();
  await expect(page.getByRole('button', { name: 'Mute music' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mute music' })).toBeVisible();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(page.locator('.event strong')).toHaveText(hand);
  await expect(page.locator('.solo-score')).toBeVisible();
});
test('production client ships neither event bank nor live solutions', async ({
  request,
}) => {
  for (const path of [
    '/server/data/events.json',
    '/@fs/workspace/when-the-heck/server/data/events.json',
  ]) {
    const r = await request.get(path);
    expect(await r.text()).not.toContain('verificationStatus');
  }
  for (const file of readdirSync('dist/client/assets').filter((x) =>
    x.endsWith('.js'),
  )) {
    const source = readFileSync('dist/client/assets/' + file, 'utf8');
    expect(source).not.toContain('verificationStatus');
    for (const event of bank) {
      expect(source).not.toContain(event.id);
      expect(source).not.toContain(event.title);
    }
  }
});
test('two tabs in one browser profile stay in matchmaking until a different browser joins', async ({
  browser,
  baseURL,
}) => {
  const profile = await browser.newContext();
  await register(profile, baseURL!);
  const a = await profile.newPage(),
    b = await profile.newPage();
  for (const [i, p] of [a, b].entries()) {
    await p.goto(baseURL!);
    await p.getByRole('button', { name: /Quick Clash/ }).click();
    await p.getByLabel('Contestant nickname').fill('Player' + i);
    await p
      .getByRole('button', { name: 'Find a rival →', exact: true })
      .click();
    await expect(p.getByText('Searching for a rival…')).toBeVisible();
  }
  await b.getByRole('button', { name: 'Cancel search' }).click();
  const guest = await browser.newContext(),
    c = await guest.newPage();
  await register(guest, baseURL!);
  await c.goto(baseURL!);
  await c.getByRole('button', { name: /Quick Clash/ }).click();
  await c.getByLabel('Contestant nickname').fill('Guest');
  await c.getByRole('button', { name: 'Find a rival →', exact: true }).click();
  await expect(a.locator('.roster')).toContainText('Guest');
  await expect(c.locator('.roster')).toContainText('Player0');
  await guest.close();
  await profile.close();
});

test('theme follows the system, persists overrides, and distinguishes partial matches', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();

  const root = page.locator('html');
  const theme = page.getByRole('combobox', { name: 'Color theme' });
  await expect(theme).toHaveValue('system');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await theme.selectOption('dark');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(theme).toHaveValue('dark');
  await page.getByRole('button', { name: 'Close menu' }).click();

  await page
    .getByRole('button', { name: 'Historical Events', exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Historical Events', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  for (const [indices, count, color] of [
    [[3, 2, 0, 1], 1, 'rgb(145, 197, 186)'],
    [[3, 1, 0, 2], 2, 'rgb(244, 197, 66)'],
  ] as const) {
    await page.getByRole('button', { name: /How to play/ }).click();
    for (const [slot, event] of indices.entries()) {
      await page.locator('.year-chip').nth(slot).click();
      await page.locator('.event').nth(event).click();
    }
    await page.getByRole('button', { name: 'Lock it in!' }).click();
    await expect(page.locator('.verdict strong')).toHaveText(count + ' / 4');
    await expect(page.locator('.verdict')).toHaveCSS('background-color', color);
    await page.getByRole('button', { name: 'Got it!' }).click();
  }
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await theme.selectOption('light');
  await expect(root).toHaveAttribute('data-theme', 'light');
});

test('a player can register and sign in from a second browser', async ({
  browser,
  page,
  baseURL,
}) => {
  const username = 'tester_' + Date.now();
  await page.goto('/');
  const menu = { name: 'Menu', exact: true };
  await page.getByRole('button', menu).click();
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page
    .getByLabel('Password', { exact: true })
    .fill('An example test passphrase.');
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByText('Signed in as ' + username)).toBeVisible();
  const second = await browser.newContext();
  try {
    const other = await second.newPage();
    await other.goto(baseURL!);
    await other.getByRole('button', menu).click();
    await other.getByRole('button', { name: 'Sign in', exact: true }).click();
    await other.getByLabel('Username', { exact: true }).fill(username);
    await other
      .getByLabel('Password', { exact: true })
      .fill('An example test passphrase.');
    await other.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(other.getByText('Signed in as ' + username)).toBeVisible();
    await other.getByRole('button', { name: 'Sign out' }).click();
    await expect(
      other.getByRole('button', { name: 'Sign up', exact: true }),
    ).toBeVisible();
  } finally {
    await second.close();
  }
});
test('both contestants see a draw headline after five unanswered-order ties', async ({
  browser,
  baseURL,
}) => {
  const people = await Promise.all([browser.newPage(), browser.newPage()]);
  try {
    const [a, b] = people;
    await a.goto(baseURL!);
    await a.getByRole('button', { name: /Beat Your Buddy/ }).click();
    await a.getByLabel('Contestant nickname').fill('Ada');
    await a.getByRole('button', { name: 'Create room →' }).click();
    await b.goto(
      baseURL + '/?room=' + (await a.locator('.roomcode').innerText()),
    );
    await b.getByLabel('Contestant nickname').fill('Bob');
    await b.getByRole('button', { name: 'Join room →' }).click();
    await Promise.all(
      people.map((p) => p.getByRole('button', { name: /I’m ready/ }).click()),
    );
    for (let round = 0; round < 5; round++) {
      await Promise.all(
        people.map(async (p) => {
          await expect(p.locator('.event')).toHaveCount(4, { timeout: 12000 });
          for (let i = 0; i < 4; i++) {
            await p.keyboard.press(String(i + 1));
            await p.keyboard.press('abcd'[i]);
          }
          await p.getByRole('button', { name: 'Lock it in!' }).click();
          await expect(p.locator('.timeline li')).toHaveCount(4);
        }),
      );
    }
    for (const p of people)
      await expect(p.locator('.final h1')).toHaveText('A dead heat!', {
        timeout: 10000,
      });
  } finally {
    await Promise.all(people.map((p) => p.close()));
  }
});
test('lobby share sends just the invitation and visible room code', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        document.body.dataset.invite = data.text;
      },
    }),
  );
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: /Beat Your Buddy/ }).click();
  await page.getByLabel('Contestant nickname').fill('Anita');
  await page.getByRole('button', { name: 'Create room →' }).click();
  const code = await page.locator('.roomcode').innerText();
  await page.getByRole('button', { name: 'Share invite' }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-invite',
    'Play a round of When the Heck?! with me. ' +
      new URL(page.url()).origin +
      '/?room=' +
      code,
  );
});
