// Performance probe: plays a level with the autopilot and reports frame-time statistics.
// Usage: node scripts/perf.mjs <level> <seconds> [query]   (needs `npm run preview` on :4173)
import { chromium } from 'playwright';
const [level = 'w1l2', secs = '15', query = ''] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-vsync'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.addInitScript(() =>
  localStorage.setItem(
    'star-hopper.save.v1',
    JSON.stringify({ version: 1, tutorialSeen: true, settings: { quality: 'low', lang: 'en' } }),
  ),
);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:4173/?e2e=1&webgl${query}`);
await page.waitForFunction(() => window.__starHopper?.state().frames > 10, null, { timeout: 60000 });
const t0 = Date.now();
await page.evaluate((id) => window.__starHopper.start(id), level);
await page.waitForFunction(() => window.__starHopper.state().state === 'playing', null, { timeout: 60000 });
const loadMs = Date.now() - t0;
if (process.env.RUN === 'straight') {
  // Controlled straight run (w1l1 corridor) — isolates motion smoothness.
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__starHopper.resetPerf());
  await page.waitForTimeout(Number(secs) * 1000);
  await page.keyboard.up('KeyW');
} else {
  await page.evaluate(() => {
    window.__starHopper.resetPerf();
    window.__starHopper.autopilot(true);
  });
  await page.waitForTimeout(Number(secs) * 1000);
}
const report = await page.evaluate(() => window.__starHopper.perf());
console.log(JSON.stringify({ level, query, loadMs, ...report, errors: errors.length }, null, 1));
await browser.close();
