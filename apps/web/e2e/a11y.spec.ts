import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { newGuest, signIn } from './support/session';

// The audit script returns the page title, then one line per piece of text whose contrast is too low.
const audit = readFileSync(join(__dirname, 'support', 'contrast.js'), 'utf8');

// The lobby is left out: its play panel is a gradient, which the script cannot measure (it was checked by eye).
const PAGES = ['/store', '/achievements', '/friends', '/profile', '/leaderboard', '/tournaments', '/rewards', '/watch', '/about', '/how-to-play-ludo'];

for (const path of PAGES) {
  test(`light theme: text on ${path} is readable`, async ({ page, request }) => {
    await signIn(page, await newGuest(request), { theme: 'light' });
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(800);
    const [, ...problems] = ((await page.evaluate(audit)) as string).split('\n').filter(Boolean);
    expect(problems).toEqual([]);
  });
}

test('every page has one main heading and a way to skip the menu', async ({ page, request }) => {
  await signIn(page, await newGuest(request));
  for (const path of ['/', '/store', '/profile', '/about']) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached();
  }
});
