import { expect, test, type Page } from '@playwright/test';

/**
 * Messages printed by the browser / GPU driver itself (not by the game) in headless
 * software-rendering environments. Anything else on the console fails the test.
 */
const ENVIRONMENT_NOISE = [
  /GL Driver Message/i,
  /valid external Instance reference/i,
  /GPU stall due to ReadPixels/i,
  /Automatic fallback to software WebGL/i,
  // Chromium logs this itself when the machine has no WebGPU adapter (the game then uses WebGL 2).
  /^No available adapters\.$/,
];

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const text = m.text();
    if (!ENVIRONMENT_NOISE.some((r) => r.test(text))) problems.push(`[${m.type()}] ${text}`);
  });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  return problems;
}

async function boot(page: Page, query = '&webgl'): Promise<void> {
  await page.goto(`/?e2e=1${query}`);
  await page.waitForFunction(
    () =>
      ((window as unknown as { __starHopper?: { state(): { frames: number } } }).__starHopper?.state()
        .frames ?? 0) > 20,
    null,
    {
      timeout: 60_000,
    },
  );
  await expect(page.getByTestId('play')).toBeVisible();
}

const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __starHopper: { state(): Record<string, unknown> } }).__starHopper.state(),
  );

test.describe('Star Hopper', () => {
  test('boots to the main menu with no console errors (WebGPU probe → fallback)', async ({ page }) => {
    const problems = watchConsole(page);
    await boot(page, '');
    const s = await state(page);
    expect(['WebGPU', 'WebGL2']).toContain(s.renderer);
    await page.waitForTimeout(1000);
    expect(problems).toEqual([]);
  });

  test('menus: map, level card, settings, credits and back', async ({ page }) => {
    const problems = watchConsole(page);
    await boot(page);
    await page.getByTestId('settings').click();
    await expect(page.getByTestId('lang-auto')).toBeVisible();
    await page.getByTestId('settings-back').click();
    await page.getByTestId('credits').click();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByTestId('play')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('switches language (uk / de / en) and remembers it after reload', async ({ page }) => {
    const problems = watchConsole(page);
    await boot(page);
    await page.getByTestId('settings').click();
    await page.getByTestId('lang-uk').click();
    await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible();
    await page.getByTestId('settings-back').click();
    await expect(page.getByTestId('play')).toHaveText('Грати');

    await page.getByTestId('settings').click();
    await page.getByTestId('lang-de').click();
    await page.getByTestId('settings-back').click();
    await expect(page.getByTestId('play')).toHaveText('Spielen');

    await page.reload();
    await page.waitForFunction(
      () => (window as unknown as { __starHopper?: unknown }).__starHopper !== undefined,
    );
    await expect(page.getByTestId('play')).toHaveText('Spielen');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');

    await page.getByTestId('settings').click();
    await page.getByTestId('lang-en').click();
    await page.getByTestId('settings-back').click();
    await expect(page.getByTestId('play')).toHaveText('Play');
    expect(problems).toEqual([]);
  });

  test('plays through level 1 with a scripted autopilot and saves the result', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'full playthrough runs once (desktop)');
    const problems = watchConsole(page);
    await boot(page);
    await page.getByTestId('play').click();
    // First launch shows the story, which starts level 1.
    await page.getByTestId('story-go').click();
    await page.waitForFunction(
      () =>
        (window as unknown as { __starHopper: { state(): { state: string } } }).__starHopper.state().state ===
        'playing',
    );
    expect((await state(page)).level).toBe('w1l1');
    // Real keyboard input moves the hero.
    const before = (await state(page)).player as { z: number };
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyW');
    const after = (await state(page)).player as { z: number };
    expect(after.z).toBeGreaterThan(before.z + 0.5);

    await page.evaluate(() =>
      (window as unknown as { __starHopper: { autopilot(on: boolean): void } }).__starHopper.autopilot(true),
    );
    await expect(page.getByTestId('victory')).toBeVisible({ timeout: 150_000 });
    await expect(page.getByTestId('victory-next')).toBeVisible();

    // Progress is persisted: level 2 is unlocked on the map.
    await page.getByTestId('victory-map').click();
    await expect(page.getByTestId('level-w1l2')).toBeEnabled();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('star-hopper.save.v1') ?? '{}'));
    expect(saved.levels.w1l1.completed).toBe(true);
    expect(saved.crystals).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test('pause with Escape, resume, quit to the map', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'keyboard test');
    const problems = watchConsole(page);
    await boot(page);
    await page.evaluate(() =>
      (window as unknown as { __starHopper: { start(id: string): Promise<void> } }).__starHopper.start(
        'w1l1',
      ),
    );
    await page.waitForFunction(
      () =>
        (window as unknown as { __starHopper: { state(): { state: string } } }).__starHopper.state().state ===
        'playing',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('resume')).toBeVisible();
    expect((await state(page)).state).toBe('paused');
    await page.getByTestId('resume').click();
    await expect.poll(async () => (await state(page)).state).toBe('playing');
    await page.getByTestId('pause').click();
    await page.getByTestId('quit').click();
    await expect(page.getByTestId('level-w1l1')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('skin shop: buying deducts crystals and equips the skin', async ({ page }) => {
    const problems = watchConsole(page);
    await page.addInitScript(() => {
      if (!localStorage.getItem('star-hopper.save.v1'))
        localStorage.setItem(
          'star-hopper.save.v1',
          JSON.stringify({
            version: 1,
            crystals: 250,
            ownedSkins: ['classic'],
            selectedSkin: 'classic',
            settings: { lang: 'en' },
          }),
        );
    });
    await boot(page);
    await page.getByTestId('shop').click();
    await page.getByTestId('buy-nova').click();
    await expect(page.locator('.wallet')).toContainText('150');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('star-hopper.save.v1')!));
    expect(saved.ownedSkins).toContain('nova');
    expect(saved.selectedSkin).toBe('nova');
    // Too expensive now.
    await page.getByTestId('buy-prism').click();
    await expect(page.locator('.wallet')).toContainText('150');
    await page.getByTestId('shop-back').click();
    expect(problems).toEqual([]);
  });

  test('no GPU memory leaks when switching levels', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'runs once');
    await boot(page);
    const start = (id: string) =>
      page.evaluate(async (lid) => {
        const sh = (
          window as unknown as {
            __starHopper: { start(id: string): Promise<void>; state(): { state: string } };
          }
        ).__starHopper;
        await sh.start(lid);
      }, id);
    const mem = () =>
      page.evaluate(() =>
        (
          window as unknown as { __starHopper: { memory(): { geometries: number; textures: number } } }
        ).__starHopper.memory(),
      );
    await start('w1l1');
    await page.waitForTimeout(800);
    await start('w1l2');
    await page.waitForTimeout(800);
    const a = await mem();
    for (const id of ['w2l2', 'w3l1', 'w1l2']) {
      await start(id);
      await page.waitForTimeout(800);
    }
    const b = await mem();
    // Same level loaded again → same resource counts (small slack for pooled meshes).
    expect(b.geometries).toBeLessThanOrEqual(a.geometries + 3);
    expect(b.textures).toBeLessThanOrEqual(a.textures + 1);
  });

  test('touch devices: on-screen controls appear and the jump button works', async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad', 'iPad emulation only');
    const problems = watchConsole(page);
    await boot(page);
    // Landscape: no rotate hint.
    await expect(page.locator('.rotate')).toBeHidden();
    await page.getByTestId('play').tap();
    await page.getByTestId('story-go').tap();
    await page.waitForFunction(
      () =>
        (window as unknown as { __starHopper: { state(): { state: string } } }).__starHopper.state().state ===
        'playing',
    );
    const jump = page.locator('.tbtn-jump');
    await expect(jump).toBeVisible();
    await expect(page.locator('.tbtn-dash')).toBeVisible();
    await page.waitForTimeout(800);
    const y0 = ((await state(page)).player as { y: number }).y;
    const box = (await jump.boundingBox())!;
    // Hold the jump button via a raw touch sequence.
    const cdp = await page.context().newCDPSession(page);
    const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
    // Software rendering can be slow, so poll for the jump instead of a fixed wait.
    let maxY = y0;
    await expect
      .poll(
        async () => {
          maxY = Math.max(maxY, ((await state(page)).player as { y: number }).y);
          return maxY;
        },
        { timeout: 15_000, intervals: [50] },
      )
      .toBeGreaterThan(y0 + 0.5);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Pause button sits inside the safe area and works by touch.
    await page.getByTestId('pause').tap();
    await expect(page.getByTestId('resume')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('portrait orientation on a tablet shows the rotate hint', async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad', 'iPad emulation only');
    await page.setViewportSize({ width: 834, height: 1194 });
    await boot(page);
    await expect(page.locator('.rotate')).toBeVisible();
  });
});
