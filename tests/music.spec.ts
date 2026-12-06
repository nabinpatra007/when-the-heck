import { expect, test } from '@playwright/test';

test('a round changes music at ten seconds, honors mute, and gives one private answer tone', async ({
  page,
}) => {
  // Observe the real Web Audio nodes without changing the clock or audio output.
  const events: {
    type: string;
    length: number;
    delay: number;
    offset: number;
  }[] = [];
  await page.exposeFunction('observeMusic', (event: (typeof events)[number]) =>
    events.push(event),
  );
  await page.addInitScript(() => {
    const observe = (
      window as unknown as { observeMusic: (entry: object) => void }
    ).observeMusic;
    const bufferStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      observe({
        type: 'track',
        length: this.buffer?.duration,
        delay: (args[0] ?? 0) - this.context.currentTime,
        offset: args[1] ?? 0,
      });
      return bufferStart.apply(this, args);
    };
    const oscillatorStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      observe({ type: this.type, length: 0, delay: 0, offset: 0 });
      return oscillatorStart.apply(this, args);
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Unmute music' }),
  ).toBeVisible();
  expect(events.filter((e) => e.type === 'track')).toHaveLength(0);
  await page.getByRole('button', { name: 'Unmute music' }).click();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await page.getByRole('button', { name: /How to play/ }).click();
  const tracks = () => events.filter((e) => e.type === 'track');
  await expect
    .poll(() => tracks().some((x) => x.length > 3.9 && x.length < 4.1))
    .toBe(true);
  for (const [slot, i] of [3, 1, 2, 0].entries()) {
    await page.locator('.year-chip').nth(slot).click();
    await page.locator('.event').nth(i).click();
  }
  await page.getByRole('button', { name: 'Lock it in!' }).click();
  await expect
    .poll(() => events.filter((x) => x.type === 'triangle').length)
    .toBe(4);
  await page.getByRole('button', { name: 'Got it!' }).click();
  await page.getByRole('button', { name: /Single Player/ }).click();
  await page.getByLabel('Contestant nickname').fill('Melody');
  await page.getByRole('button', { name: /Start solo run/ }).click();
  await expect(page.locator('.event')).toHaveCount(4);
  await expect
    .poll(() =>
      tracks().some((x) => Math.abs(x.length - 7.5) < 0.05 && x.delay < 0.2),
    )
    .toBe(true);
  await expect
    .poll(() =>
      tracks().some(
        (x) =>
          Math.abs(x.length - 10) < 0.05 && x.delay > 28 && x.delay <= 30.1,
      ),
    )
    .toBe(true);

  await expect(page.locator('.clockline b')).toHaveText('10s', {
    timeout: 35000,
  });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Mute music' }).click();
  await expect(page.locator('.clockline b')).toHaveText('9s', {
    timeout: 35000,
  });
  expect(
    Number(
      await page.locator('.round-bezel rect').getAttribute('stroke-dashoffset'),
    ),
  ).toBeGreaterThan(75);
  const before = tracks().length;
  await page.getByRole('button', { name: 'Unmute music' }).click();
  await expect
    .poll(() =>
      tracks()
        .slice(before)
        .some(
          (x) =>
            Math.abs(x.length - 10) < 0.05 &&
            x.delay < 0.2 &&
            x.offset >= 0.9 &&
            x.offset < 4,
        ),
    )
    .toBe(true);

  // Dealt hands are always shuffled away from the solution.
  await page.getByRole('button', { name: 'Mute music' }).click();
  await page.getByRole('button', { name: 'Close menu' }).click();
  for (let slot = 0; slot < 4; slot++) {
    await page.locator('.year-chip').nth(slot).click();
    await page.locator('.event').nth(slot).click();
  }
  await page.getByRole('button', { name: 'Lock it in!' }).click();
  await expect(page.locator('.verdict')).toContainText('/ 4');
  await expect
    .poll(() => events.filter((x) => x.type === 'sawtooth').length)
    .toBe(3);
  await expect(page.locator('.timeline li')).toHaveCount(4);
  expect(events.filter((x) => x.type === 'sawtooth')).toHaveLength(3);
});
