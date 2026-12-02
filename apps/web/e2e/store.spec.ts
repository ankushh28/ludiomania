import { expect, test } from '@playwright/test';
import { newGuest, signIn } from './support/session';

test('a player buys a board, equips it, and cannot afford the next one', async ({ page, request }) => {
  await signIn(page, await newGuest(request));
  await page.goto('/store');
  await expect(page.getByRole('heading', { name: 'Store' })).toBeVisible();
  const coins = page.getByLabel(/\d+ coins/).first();
  await expect(coins).toHaveText(/1000/);

  // Midnight costs 800 coins.
  const midnight = page.locator('div', { has: page.getByText('Midnight', { exact: true }) }).filter({ has: page.getByRole('button') }).last();
  await midnight.getByRole('button', { name: /800/ }).click();
  await expect(page.getByText('Purchased Midnight!')).toBeVisible();
  await expect(coins).toHaveText(/200/);

  await midnight.getByRole('button', { name: 'Equip' }).click();
  await expect(page.getByText('Midnight equipped')).toBeVisible();
  await expect(midnight.getByRole('button', { name: /Equipped/ })).toBeDisabled();

  // Sunset costs 1200: with 200 coins left the button is disabled.
  const sunset = page.locator('div', { has: page.getByText('Sunset', { exact: true }) }).filter({ has: page.getByRole('button') }).last();
  await expect(sunset.getByRole('button', { name: /1200/ })).toBeDisabled();
});

test('the inventory tab shows what was bought', async ({ page, request }) => {
  const guest = await newGuest(request);
  await signIn(page, guest);
  await page.goto('/store');
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await expect(page.getByText('Classic', { exact: true })).toBeVisible(); // the free starter board
});
