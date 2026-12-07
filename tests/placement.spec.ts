import { expect, test } from '@playwright/test';
for (const touch of [false, true]) {
  test(
    'placements stay synchronized with ' + (touch ? 'touch' : 'mouse'),
    async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        viewport: { width: touch ? 360 : 1100, height: 840 },
        hasTouch: touch,
        isMobile: touch,
        colorScheme: touch ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      const p = await context.newPage();
      try {
        await p.goto(baseURL!);
        await p.getByRole('button', { name: /How to play/ }).click();
        const tiles = p.locator('.year-chip'),
          events = p.locator('[data-event]'),
          count = p.locator('.rankmeta b');
        const yellow = await tiles
          .first()
          .evaluate((e) => getComputedStyle(e).backgroundColor);
        const center = async (locator: ReturnType<typeof p.locator>) => {
          const box = (await locator.boundingBox())!;
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        };
        const from = await center(tiles.first()),
          to = await center(events.first());
        const cdp = await context.newCDPSession(p);
        async function move() {
          if (touch) {
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [from],
            });
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [to],
            });
          } else {
            await p.mouse.move(from.x, from.y);
            await p.mouse.down();
            await p.mouse.move(to.x, to.y, { steps: 5 });
          }
          await expect(events.first()).toHaveClass(/drop-target/);
        }
        await move();
        if (touch)
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchCancel',
            touchPoints: [],
          });
        else {
          await p.mouse.move(1, 1);
          await p.mouse.up();
        }
        await expect(count).toHaveText('0 / 4');
        await expect(tiles.first()).toHaveCSS('background-color', yellow);
        await move();
        if (touch)
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: [],
          });
        else await p.mouse.up();
        await expect(count).toHaveText('1 / 4');
        await expect(events.first().locator('.year-slot')).toHaveText(
          await tiles.first().innerText(),
        );
        await expect(tiles.first()).toHaveCSS(
          'background-color',
          'rgb(36, 33, 29)',
        );
        await expect(tiles.first()).toHaveCSS('color', 'rgb(252, 243, 218)');
        const activate = async (loc: ReturnType<typeof p.locator>) => {
          if (touch) await loc.tap();
          else await loc.click();
        };
        await activate(tiles.nth(1));
        await activate(events.first());
        await expect(tiles.first()).toHaveCSS('background-color', yellow);
        await expect(count).toHaveText('1 / 4');
        await activate(tiles.nth(1));
        await activate(events.nth(2));
        await expect(events.first().locator('.year-slot')).toHaveText('Year');
        await activate(events.nth(2));
        await expect(count).toHaveText('0 / 4');
        await expect(tiles.nth(1)).toHaveCSS('background-color', yellow);
        await activate(p.getByRole('button', { name: /Undo/ }));
        await expect(count).toHaveText('1 / 4');
        await activate(p.getByRole('button', { name: 'Reset' }));
        await expect(count).toHaveText('0 / 4');
      } finally {
        await context.close();
      }
    },
  );
}
