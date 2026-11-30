// Dev helper: opens the game, captures console output and screenshots.
import { chromium } from 'playwright';
const out = process.argv[2] ?? '/tmp/shot';
const level = process.argv[3];
const browser = await chromium.launch({
  executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-webgpu',
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto('http://localhost:4173/?e2e=1' + (process.env.Q ?? ''));
await page.waitForFunction(() => window.__starHopper?.state().frames > 30, null, { timeout: 60000 });
await page.screenshot({ path: `${out}-menu.png` });
if (level) {
  await page.evaluate((id) => window.__starHopper.start(id), level);
  await page.waitForFunction(() => window.__starHopper.state().state === 'playing', null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}-level.png` });
  if (process.argv[4] === 'auto') {
    await page.evaluate(() => window.__starHopper.autopilot(true));
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${out}-auto${i}.png` });
    }
  }
}
console.log(JSON.stringify(await page.evaluate(() => window.__starHopper.state())));
console.log(logs.join('\n'));
await browser.close();
