import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  channel: 'chrome',
}).catch(() => chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] }));

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto('http://localhost:5173', { waitUntil: 'load' });
await page.waitForSelector('#screen-title:not(.hidden)', { timeout: 30000 });
await page.waitForTimeout(1500);
// Play â†’ Ring Run â†’ Easy â†’ Speedboat
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-mode:not(.hidden)');
await page.keyboard.press('ArrowDown', { delay: 120 });
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-difficulty:not(.hidden)');
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-boat:not(.hidden)');
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#hud:not(.hidden)');
await page.waitForTimeout(1000);

const st = async () => page.evaluate(() => window.__bootspel.state());
console.log('start state:', JSON.stringify(await st()));

// Ring 1 of Ring Run is at t=0.1: x = 40-17+sin(0.6)*70 â‰ˆ 62.5, z = 38.
// Teleport 40m north of it, face south, drive through.
await page.evaluate(() => window.__bootspel.teleport(62.5, 55, 0));
await page.waitForTimeout(300);
await page.keyboard.down('KeyW');
let passed = null;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(500);
  const s = await st();
  if (s.objective >= 1) { passed = s; break; }
}
await page.keyboard.up('KeyW');
console.log('after driving through ring 1:', JSON.stringify(passed ?? (await st())));
await page.screenshot({ path: 'verify-out/09-ring-pass.png' });

const hud = {
  score: await page.locator('#hud-score').innerText(),
  objective: await page.locator('#hud-objective').innerText(),
};
console.log('HUD:', JSON.stringify(hud));
console.log('PAGE ERRORS:', pageErrors.length, pageErrors.slice(0, 3));
await browser.close();

