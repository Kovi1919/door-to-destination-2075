import { test, expect, type Page } from '@playwright/test';

type Twin = { scrub: (t: number) => void; pause: () => void; eventTime: (to: string) => number | undefined; result: { outcome: string; events: { type: string; message: string }[] } };

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByText('SIMULATED · ASSUMPTION-DEPENDENT · NOT CERTIFIED')).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { __twin?: Twin }).__twin);
  await page.evaluate(() => (window as unknown as { __twin: Twin }).__twin.pause());
}

async function jumpTo(page: Page, state: string, offset = 2) {
  await page.evaluate(
    ([s, o]) => {
      const tw = (window as unknown as { __twin: Twin }).__twin;
      tw.pause();
      tw.scrub((tw.eventTime(s as string) ?? 0) + (o as number));
    },
    [state, offset],
  );
  await page.waitForTimeout(800);
}

test('air hop: roof rotors out, climb and cruise at 250 km/h', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('airhop30');
  await jumpTo(page, 'VERTICAL_CLIMB', 8);
  await expect(page.locator('.hud-mode code')).toHaveText('VERTICAL_CLIMB');
  await page.screenshot({ path: 'e2e/screenshots/01-air-vertical-climb.png' });
  await jumpTo(page, 'AIR_CRUISE', 40);
  await expect(page.locator('.hud-mode code')).toHaveText('AIR_CRUISE');
  await page.screenshot({ path: 'e2e/screenshots/02-air-cruise.png' });
  const outcome = await page.evaluate(() => (window as unknown as { __twin: Twin }).__twin.result.outcome);
  expect(outcome).toBe('Arrived');
});

test('roof rotors deploy step by step, in slow motion, and loop in the rotor demo', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('airhop30');
  await page.getByRole('button', { name: 'Close-up', exact: true }).click();
  const steps: [number, RegExp, string][] = [
    [0.9, /Rail doors opening/, '09-rotor-1-rail-doors.png'],
    [4.2, /Arms rising into the X/, '10-rotor-2-arms.png'],
    [6.8, /Down-locks engaging/, '11-rotor-3-locks.png'],
    [7.9, /blades unfolding/, '12-rotor-4-blades.png'],
    [10, /Deployed and locked/, '13-rotor-5-deployed.png'],
  ];
  for (const [t, re, file] of steps) {
    await jumpTo(page, 'ROTORS_OUT', t);
    await expect(page.locator('.duct-stage')).toContainText(re);
    await page.locator('.scene-wrap').screenshot({ path: `e2e/screenshots/${file}` });
  }
  // playing through the unfold at 60x drops to slow motion
  await page.getByLabel('Playback speed').selectOption({ label: '60×' });
  await jumpTo(page, 'ROTORS_OUT', 0.5);
  await page.getByRole('button', { name: /Play/ }).click();
  await expect(page.locator('.slowmo-badge')).toContainText('Slow motion');
  await page.getByRole('button', { name: /Pause/ }).click();
  // the showroom loop (visual only)
  await page.getByRole('button', { name: 'Rotor demo' }).click();
  await expect(page.locator('.slowmo-badge.demo')).toBeVisible();
  await page.waitForTimeout(4500);
  await expect(page.locator('.duct-stage')).not.toContainText('Stowed');
});

test('Csorvás chain: air hop, then its own built-in maglev merges into the full-speed lane at the 2 s headway', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('csorvas');
  await jumpTo(page, 'GUIDEWAY_ENTRY', 4);
  await expect(page.locator('.hud-mode code')).toHaveText('GUIDEWAY_ENTRY');
  await page.getByRole('button', { name: 'Side cutaway' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'e2e/screenshots/03-guideway-entry-cutaway.png' });
  await page.getByRole('button', { name: 'Follow' }).click();
  await jumpTo(page, 'MERGE', 3);
  await expect(page.locator('.hud-mode code')).toHaveText('MERGE');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'e2e/screenshots/04-merge-into-full-speed-lane.png' });
  await jumpTo(page, 'MAGLEV_CRUISE', 60);
  await expect(page.locator('.hud-mode code')).toHaveText('MAGLEV_CRUISE');
  const outcome = await page.evaluate(() => (window as unknown as { __twin: Twin }).__twin.result.outcome);
  expect(outcome).toBe('Arrived');
});

test('multi-lane highway trip: speed-up lane, merge, full-speed lane at the 2 s headway, exit lane', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('intercity');
  await jumpTo(page, 'ROAD_DRIVE', 30);
  await expect(page.locator('.hud-mode code')).toHaveText('ROAD_DRIVE');
  await page.screenshot({ path: 'e2e/screenshots/05-road.png' });
  await jumpTo(page, 'MAGLEV_ACCEL', 20);
  await expect(page.locator('.hud-mode code')).toHaveText('MAGLEV_ACCEL');
  await jumpTo(page, 'MAGLEV_ACCEL', 110);
  await expect(page.locator('.hud-foot')).toContainText('speed-up lane');
  await jumpTo(page, 'MAGLEV_CRUISE', 60);
  await expect(page.locator('.hud-mode code')).toHaveText('MAGLEV_CRUISE');
  await expect(page.locator('.hud-foot')).toContainText('2 s headway, 333 m');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'e2e/screenshots/06-full-speed-lane-headway.png' });
  await jumpTo(page, 'EXIT', 3);
  await expect(page.locator('.hud-mode code')).toHaveText('EXIT');
  await expect(page.locator('.timeline-strip')).toBeVisible();
});

test('fault: loss of lift ends in a safe stop on the skid glide pads', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('intercity');
  await page.getByRole('checkbox', { name: /Loss of lift at cruise/ }).check();
  await jumpTo(page, 'ABORT', 5);
  await expect(page.locator('.hud-mode code')).toHaveText('ABORT');
  await expect(page.getByRole('status')).toContainText('Safe stop');
  await expect(page.locator('.events')).toContainText('glide pads of its Halbach skids');
  await page.getByRole('button', { name: 'Refusals and faults' }).click();
  await expect(page.locator('.events')).toContainText('loss of lift');
});

test('fault: a whole arm lost in cruise fires the whole-pod parachute from the tail deck', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('airhop30');
  await page.getByRole('checkbox', { name: /Whole arm lost/ }).check();
  await jumpTo(page, 'PARACHUTE', 20);
  await expect(page.locator('.hud-mode code')).toHaveText('PARACHUTE');
  await page.waitForTimeout(600);
  await page.locator('.scene-wrap').screenshot({ path: 'e2e/screenshots/07-parachute.png' });
  await expect(page.getByRole('status')).toContainText('whole-pod parachute');
});

test('the Lounge refuses air mode and drives instead', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('airhop30');
  await page.getByLabel('Pod model').selectOption('lounge');
  await expect(page.locator('.events')).toContainText('has no rotors');
  await expect(page.getByRole('status')).toContainText('road fallback');
});

test('approach above the drive-on speed is refused and shown in the log', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Route preset').selectOption('intercity');
  await page.getByRole('tab', { name: 'Parameters' }).click();
  const input = page.locator('label.param', { hasText: 'Approach target speed at gate' }).locator('input');
  await input.fill('60');
  await page.getByRole('tab', { name: 'State log' }).click();
  await expect(page.locator('.events')).toContainText('exceeds the 20 km/h transition limit');
});

test('exports download CSV and JSON', async ({ page }) => {
  await ready(page);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Telemetry CSV' }).click()]);
  expect(csv.suggestedFilename()).toMatch(/telemetry\.csv$/);
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Full run JSON' }).click()]);
  expect(json.suggestedFilename()).toMatch(/\.json$/);
});

test('no network requests beyond the page itself (no tracking)', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:' && u.protocol !== 'blob:') external.push(r.url());
  });
  await ready(page);
  await page.waitForTimeout(1500);
  expect(external).toEqual([]);
});

test('phone width: caveat visible and no horizontal page scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await ready(page);
  await expect(page.locator('.caveat')).toBeInViewport();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'e2e/screenshots/08-phone.png', fullPage: false });
  await page.locator('.foot').scrollIntoViewIfNeeded();
  await expect(page.locator('.foot')).toContainText('not certified');
});
