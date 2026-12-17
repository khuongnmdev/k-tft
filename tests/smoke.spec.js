// Smoke tests of the main k-tft pages. They use live MetaTFT data, so they check that things
// render, not exact numbers. Fixture players come from AGENTS.md section 6.
import { expect, test } from '@playwright/test';

const PLAYER = '?r=vn&id=Tejaz%239101';
const COMPARE =
  'compare.html?r1=vn&id1=Akite+B%C3%A1nh+M%C3%AC%23akite&r2=vn&id2=Tejaz%239101&r3=vn&id3=Subin2020%234974&s=TFTSet19';

// Page errors and console errors fail a test. A failed image/resource load (CDN hiccup) is
// logged by the browser as a console error too; those are not app bugs, so they are ignored.
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/Failed to load resource/i.test(msg.text())) {
      errors.push(`console: ${msg.text()}`);
    }
  });
  return errors;
}

test('home page loads with tabs and no errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.locator('#view-tabs')).toBeVisible();
  await expect(page.locator('#tab-meta')).toBeVisible();
  await expect(page.locator('#player')).toBeVisible();
  expect(errors).toEqual([]);
});

test('meta tier list renders comps', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.locator('#tab-meta').click();
  await expect(page.locator('#meta-section')).toBeVisible();
  await expect(page.locator('#tierlists-board .tier-row').first()).toBeVisible();
  await expect(page.locator('#tierlists-board .tier-row-letter').first()).toHaveText(/^[SABCDX]$/);
  expect(errors).toEqual([]);
});

test('augments and items catalogs render cards', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.locator('#tab-augments').click();
  await expect(page.locator('#augment-grid .catalog-card').first()).toBeVisible();
  await page.locator('#tab-items').click();
  await expect(page.locator('#item-grid .catalog-card').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('language switch to English updates the tabs', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.locator('#tab-profile')).toContainText('Hồ sơ kỳ thủ');
  await page.locator('#lang-btn').click();
  await page.locator('#lang-menu [data-lang="en"]').click();
  await expect(page.locator('#tab-profile')).toContainText('Player Profile');
  expect(errors).toEqual([]);
});

test('player profile loads the fixture player', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`./${PLAYER}`);
  await expect(page.locator('#player-card')).toBeVisible();
  await expect(page.locator('#player-card')).toContainText('Tejaz');
  await expect(page.locator('#matches-section')).toBeVisible();
  expect(errors).toEqual([]);
});

test('compare page shows three players', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`./${COMPARE}`);
  await expect(page.locator('#cmp-head')).toBeVisible();
  await expect(page.locator('#cmp-head')).toHaveClass(/cmp-head-3/);
  await expect(page.locator('#cmp-head')).toContainText('Tejaz');
  await expect(page.locator('#cmp-stats-section')).toBeVisible();
  expect(errors).toEqual([]);
});
