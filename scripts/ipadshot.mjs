// Dev helper: screenshots of the map, the shop and a level with touch controls (iPad landscape).
import { chromium, devices } from 'playwright';
const out = process.argv[2];
const browser = await chromium.launch({
  executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
await ctx.addInitScript(() =>
  localStorage.setItem(
    'star-hopper.save.v1',
    JSON.stringify({
      version: 1,
      crystals: 640,
      tutorialSeen: true,
      ownedSkins: ['classic', 'gold'],
      selectedSkin: 'gold',
      settings: { lang: 'uk' },
      levels: {
        w1l1: {
          completed: true,
          bestTime: 80,
          bestCrystals: 30,
          cores: [true, true, false],
          stars: [true, false, true],
        },
      },
    }),
  ),
);
const page = await ctx.newPage();
await page.goto('http://localhost:4173/?e2e=1&webgl');
await page.waitForFunction(() => window.__starHopper?.state().frames > 20, null, { timeout: 60000 });
await page.getByTestId('play').tap();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}-map.png` });
await page.evaluate(() => document.querySelector('.screen .icon-btn').click());
await page.waitForTimeout(500);
await page.getByTestId('shop').tap();
await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}-shop.png` });
await page.evaluate(() => window.__starHopper.start('w2l1'));
await page.waitForTimeout(3000);
await page.touchscreen.tap(100, 400);
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}-level.png` });
await browser.close();
