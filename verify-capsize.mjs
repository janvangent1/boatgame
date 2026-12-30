/**
 * Verifies that boats do NOT capsize during normal driving after the fixes.
 * Waits 5 seconds in menus before spawning (waves evolve), then drives each boat.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

await mkdir('verify-out', { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  channel: 'chrome',
}).catch(() => chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] }));

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

async function navigateToHud(difficulty = 'Enter', boat = 'Enter') {
  // Navigate from title
  await page.goto('http://localhost:5173', { waitUntil: 'load' });
  await page.waitForSelector('#screen-title:not(.hidden)', { timeout: 30000 });

  // Wait 5 seconds in menus so waves evolve past any zero-phase
  console.log('  Waiting 5s for waves to evolve…');
  await page.waitForTimeout(5000);

  await page.keyboard.press('Enter');
  await page.waitForSelector('#screen-mode:not(.hidden)');
  await page.keyboard.press('Enter'); // Free Roam (first item)
  await page.waitForSelector('#screen-difficulty:not(.hidden)');
  await page.keyboard.press(difficulty);
  await page.waitForSelector('#screen-boat:not(.hidden)');
  await page.keyboard.press(boat);
  await page.waitForSelector('#hud:not(.hidden)');
  await page.waitForTimeout(600);
}

const st = () => page.evaluate(() => window.__bootspel?.state());

async function driveAndCheck(label, driveSecs = 8) {
  const before = await st();
  console.log(`  [${label}] spawn state:`, JSON.stringify(before));

  // Drive forward
  await page.keyboard.down('KeyW');
  let capsized = false;
  let maxSpeed = 0;
  const samples = driveSecs * 4; // every 250ms
  for (let i = 0; i < samples; i++) {
    await page.waitForTimeout(250);
    const s = await st();
    if (!s) continue;
    if (s.boat) maxSpeed = Math.max(maxSpeed, s.boat.speed ?? 0);
    // Check capsize: if the boat has been auto-reset we'd lose position; just check speed drop
  }
  await page.keyboard.up('KeyW');

  // Now steer hard while driving to test stability
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyA');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyW');

  const after = await st();
  const hud = {
    speed: await page.locator('#hud-speed').innerText().catch(() => '?'),
    score: await page.locator('#hud-score').innerText().catch(() => '?'),
  };

  // A score below 0 means a capsize penalty was applied (-150).
  const scoredMinus = parseInt((hud.score ?? '0').replace(/[^0-9-]/g, '') || '0') < 0;
  console.log(`  [${label}] after driving: state=${JSON.stringify(after)}`);
  console.log(`  [${label}] HUD: ${JSON.stringify(hud)} capsizeDetected=${scoredMinus} maxSpeed=${maxSpeed.toFixed(1)}`);
  return { label, capsized: scoredMinus, maxSpeed, after };
}

// ─── Test each difficulty × boat ────────────────────────────────────────────

// Map: ArrowDown selects next boat in list: Speedboat→Jetski→Catamaran
const boats = [
  { name: 'Speedboat (Normal)', diffKey: 'ArrowDown', diffPresses: 1, boatPresses: 0 },
  { name: 'Jetski (Normal)',    diffKey: 'ArrowDown', diffPresses: 1, boatPresses: 1 },
  { name: 'Catamaran (Normal)', diffKey: 'ArrowDown', diffPresses: 1, boatPresses: 2 },
];

const results = [];

for (const boat of boats) {
  console.log(`\n=== ${boat.name} ===`);
  await page.goto('http://localhost:5173', { waitUntil: 'load' });
  await page.waitForSelector('#screen-title:not(.hidden)', { timeout: 30000 });
  console.log('  Waiting 5s for waves to evolve…');
  await page.waitForTimeout(5000);

  await page.keyboard.press('Enter'); // Play
  await page.waitForSelector('#screen-mode:not(.hidden)');
  await page.keyboard.press('Enter'); // Free Roam
  await page.waitForSelector('#screen-difficulty:not(.hidden)');

  // Select Normal difficulty (second item)
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#screen-boat:not(.hidden)');

  // Select boat
  for (let i = 0; i < boat.boatPresses; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud:not(.hidden)');
  await page.waitForTimeout(800);

  const r = await driveAndCheck(boat.name, 6);
  results.push(r);
  await page.screenshot({ path: `verify-out/capsize-${boat.name.replace(/[^a-z]/gi, '_')}.png` });
}

console.log('\n=== SUMMARY ===');
let allPass = true;
for (const r of results) {
  const status = r.capsized ? '❌ CAPSIZED' : '✅ OK';
  const speed = r.maxSpeed > 5 ? `speed reached ${r.maxSpeed.toFixed(1)} km/h` : '⚠️ barely moved';
  console.log(`${status}  ${r.label}  —  ${speed}`);
  if (r.capsized || r.maxSpeed < 5) allPass = false;
}
console.log(`\nPAGE ERRORS: ${pageErrors.length}`, pageErrors.slice(0, 5));
console.log(allPass ? '\n✅ ALL BOATS DRIVEABLE' : '\n❌ PROBLEMS REMAIN');

await browser.close();
