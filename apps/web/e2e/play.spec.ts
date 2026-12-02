import { expect, test } from '@playwright/test';

// Requires the full stack (web + server + MongoDB), e.g. `docker compose up`.
test('guest can start a game against the computer and roll the dice', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await page.getByRole('button', { name: /Play vs computer/i }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{5}/);
  await expect(page.getByRole('img', { name: 'Ludo board' })).toBeVisible();
  const dice = page.getByRole('button', { name: 'Roll dice' });
  await expect(dice).toBeEnabled({ timeout: 15000 });
  await dice.click();
  await expect(page.getByLabel(/token/).first()).toBeVisible();
});

// Regression: a hard reload inside a room used to bounce the player to the lobby before the saved session was restored.
test('reloading inside a room keeps the player at the table', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await page.getByRole('button', { name: /Play vs computer/i }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{5}/);
  const url = page.url();
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('img', { name: 'Ludo board' })).toBeVisible({ timeout: 20000 });
});
