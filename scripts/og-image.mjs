// Renders public/og-image.png (1200×630 link preview) from the live main menu.
import { chromium } from 'playwright';
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.addInitScript(() =>
  localStorage.setItem('star-hopper.save.v1', JSON.stringify({ version: 1, settings: { lang: 'uk' } })),
);
await page.goto('http://localhost:4173/?e2e=1&webgl');
await page.waitForFunction(() => window.__starHopper?.state().frames > 60, null, { timeout: 60000 });
// Keep the title, hide the buttons for a clean poster.
await page.addStyleTag({
  content:
    '.menu-col,.top-bar{display:none!important}.screen{justify-content:flex-start;padding-top:120px;align-items:flex-start;padding-left:70px}.title{font-size:84px;text-align:left}.subtitle{text-align:left;font-size:26px}',
});
await page.waitForTimeout(2500);
await page.screenshot({ path: new URL('../public/og-image.png', import.meta.url).pathname });
await browser.close();
