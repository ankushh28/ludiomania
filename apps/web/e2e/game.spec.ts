import { expect, test } from '@playwright/test';
import { newGuest, signIn } from './support/session';

test('the offline game starts without signing in and the keyboard rolls the dice', async ({ page }) => {
  await page.goto('/offline');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('img', { name: 'Ludo board' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Roll dice' })).toBeEnabled({ timeout: 10_000 });
  await page.keyboard.press('r');
  await expect(page.getByRole('status').filter({ hasText: /rolled a [1-6]/ }).first()).toBeAttached({ timeout: 10_000 });
});

test('the screen reader summary says where every player\'s tokens are', async ({ page }) => {
  await page.goto('/offline');
  await page.getByRole('button', { name: 'Start game' }).click();
  const summary = page.getByRole('list', { name: 'Token positions' });
  await expect(summary.getByRole('listitem')).toHaveCount(4);
  await expect(summary).toContainText('You, red: 0 home, 0 on the board, 4 in the yard.');
});

test('Play vs computer on the server starts at once and the dice can be rolled', async ({ page, request }) => {
  await signIn(page, await newGuest(request));
  await page.goto('/');
  await page.getByRole('button', { name: /Play vs computer/i }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{5}/);
  await expect(page.getByRole('img', { name: 'Ludo board' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Roll dice' })).toBeEnabled({ timeout: 15_000 });
});

// The board is drawn from code, so its starting position must look the same on every run and in every release.
test('the starting board looks right', async ({ page }) => {
  await page.goto('/offline');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.getByRole('img', { name: 'Ludo board' });
  await expect(board).toBeVisible();
  await expect(board).toHaveScreenshot('board-start.png', { animations: 'disabled', maxDiffPixelRatio: 0.02 });
});
