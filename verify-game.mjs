+import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const OUT = 'verify-out';
mkdirSync(OUT, { recursive: true });

const consoleMsgs = [];
const pageErrors = [];

async function launch() {
  const opts = {
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-gpu-sandbox'],
  };
  try {
    return await chromium.launch({ ...opts, channel: 'chrome' });
  } catch {
    try {
      return await chromium.launch({ ...opts, channel: 'msedge' });
    } catch {
      return await chromium.launch(opts);
    }
  }
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') consoleMsgs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => pageErrors.push(String(e)));

const log = (s) => console.log('STEP: ' + s);

await page.goto('http://localhost:5173', { waitUntil: 'load' });
// wait for WASM init + first render
await page.waitForSelector('#screen-title:not(.hidden)', { timeout: 30000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/01-title.png` });
log('title screen visible');

const webgl = await page.evaluate(() => {
  const c = document.createElement('canvas');
  return !!(c.getContext('webgl2') || c.getContext('webgl'));
});
log('webgl available: ' + webgl);

// Play
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-mode:not(.hidden)', { timeout: 5000 });
log('mode select visible');
// down to Ring Run (index 1)
await page.keyboard.press('ArrowDown', { delay: 120 });
await page.waitForTimeout(150);
await page.screenshot({ path: `${OUT}/02-mode.png` });
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-difficulty:not(.hidden)', { timeout: 5000 });
log('difficulty select visible (choosing Easy)');
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-weather:not(.hidden)', { timeout: 5000 });
log('weather select visible');
await page.keyboard.press('Enter', { delay: 120 });
await page.waitForSelector('#screen-boat:not(.hidden)', { timeout: 5000 });
log('boat select visible (choosing Speedboat)');
await page.screenshot({ path: `${OUT}/03-boat-select.png` });
await page.keyboard.press('Enter', { delay: 120 });

await page.waitForSelector('#hud:not(.hidden)', { timeout: 5000 });
log('HUD visible â€” game started');
await page.waitForTimeout(2000); // let the boat settle on the water
await page.screenshot({ path: `${OUT}/04-spawn.png` });

const speedAt = async () => {
  const t = await page.locator('#hud-speed').innerText();
  return parseInt(t) || 0;
};
const speed0 = await speedAt();
log(`speed before throttle: ${speed0} km/h`);

// drive: hold W
await page.keyboard.down('KeyW');
await page.waitForTimeout(4000);
const speed1 = await speedAt();
log(`speed after 4s full throttle: ${speed1} km/h`);
await page.screenshot({ path: `${OUT}/05-driving.png` });

// steer right while driving
await page.keyboard.down('KeyD');
await page.waitForTimeout(2000);
await page.keyboard.up('KeyD');
const speed2 = await speedAt();
log(`speed while turning: ${speed2} km/h`);
await page.screenshot({ path: `${OUT}/06-turning.png` });
await page.keyboard.up('KeyW');

const hud = {
  speed: await page.locator('#hud-speed').innerText(),
  timer: await page.locator('#hud-timer').innerText(),
  score: await page.locator('#hud-score').innerText(),
  objective: await page.locator('#hud-objective').innerText(),
};
log('HUD: ' + JSON.stringify(hud));

// PROBE: pause / resume
await page.keyboard.press('Escape', { delay: 120 });
await page.waitForSelector('#screen-pause:not(.hidden)', { timeout: 3000 });
log('probe: Escape pauses â€” pause menu visible');
await page.screenshot({ path: `${OUT}/07-pause.png` });
await page.keyboard.press('Escape', { delay: 120 });
await page.waitForTimeout(1500);
const hudBack = await page.locator('#hud').isVisible();
log('probe: Escape resumes â€” HUD visible again: ' + hudBack);

// PROBE: coast to slow down, then reverse
await page.keyboard.down('KeyS');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyS');
const speed3 = await speedAt();
log(`probe: after braking/reverse: ${speed3} km/h`);

// PROBE: rapid key mashing doesn't break state
for (let i = 0; i < 10; i++) {
  await page.keyboard.press('KeyR', { delay: 120 });
  await page.keyboard.press('KeyH', { delay: 120 });
}
await page.waitForTimeout(500);
log('probe: mashed R (reset) + H (horn) x10 â€” no crash, HUD: ' + (await page.locator('#hud').isVisible()));
await page.screenshot({ path: `${OUT}/08-after-mash.png` });

// PROBE: quit to menu via pause
await page.keyboard.press('Escape', { delay: 120 });
await page.waitForTimeout(1200);
await page.keyboard.press('ArrowDown', { delay: 120 });
await page.waitForTimeout(900);
await page.keyboard.press('ArrowDown', { delay: 120 });
await page.waitForTimeout(900);
await page.keyboard.press('Enter', { delay: 120 }); // Quit to main menu
await page.waitForSelector('#screen-title:not(.hidden)', { timeout: 15000 });
log('probe: quit from pause returns to title screen');

console.log('\nCONSOLE-ERRORS/WARNINGS (' + consoleMsgs.length + '):');
for (const m of consoleMsgs.slice(0, 20)) console.log('  ' + m);
console.log('PAGE-ERRORS (' + pageErrors.length + '):');
for (const e of pageErrors.slice(0, 10)) console.log('  ' + e);
console.log('\nFINAL: speed0=' + speed0 + ' speed1=' + speed1 + ' speed3=' + speed3);

await browser.close();


