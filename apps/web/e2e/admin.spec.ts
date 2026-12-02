import { expect, test } from '@playwright/test';
import { adminSession, newGuest, signIn } from './support/session';

test('players cannot open the staff dashboard', async ({ page, request }) => {
  await signIn(page, await newGuest(request));
  await page.goto('/admin');
  await expect(page.getByText('You do not have access to the staff dashboard.')).toBeVisible();
});

test('an admin sees every tab, and the analytics tab loads real numbers', async ({ page, request }) => {
  await signIn(page, await adminSession(request));
  await page.goto('/admin');
  for (const tab of ['overview', 'analytics', 'reports', 'users', 'tournaments', 'store', 'announcements', 'matches', 'logs']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`, 'i') })).toBeVisible();
  }
  await page.getByRole('tab', { name: /^analytics/i }).click();
  await expect(page.getByText('Active today')).toBeVisible();
  await expect(page.getByLabel('Retention')).toBeVisible();
});

test('an announcement written by an admin shows up in a player\'s lobby, and can be closed', async ({ page, browser, request }) => {
  const title = `E2E news ${Date.now()}`;
  await signIn(page, await adminSession(request));
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^announcements/i }).click();
  await page.getByPlaceholder('Title').fill(title);
  await page.getByPlaceholder(/Message/).fill('Playing tonight at eight.');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(title)).toBeVisible();

  const playerPage = await browser.newPage();
  await signIn(playerPage, await newGuest(request));
  await playerPage.goto('/');
  const banner = playerPage.getByRole('status').filter({ hasText: title });
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: /^Close/ }).click();
  await expect(banner).toBeHidden();
  await playerPage.close();

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete' }).first().click();
});

test('an admin changes a price and the store shows it', async ({ page, browser, request }) => {
  await signIn(page, await adminSession(request));
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^store/i }).click();
  const row = page.locator('div.glass', { has: page.getByText(/^Forest/) }).last();
  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByLabel(/^Price/).fill('25');
  await row.getByPlaceholder(/Reason/).fill('e2e check');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('was 30');

  const playerPage = await browser.newPage();
  await signIn(playerPage, await newGuest(request));
  await playerPage.goto('/store');
  await expect(playerPage.locator('div', { has: playerPage.getByText('Forest', { exact: true }) }).last()).toContainText('25');
  await playerPage.close();

  await row.getByRole('button', { name: 'Edit' }).click(); // saving closed the editor
  await row.getByRole('button', { name: 'Undo my changes' }).click(); // leave the catalogue as we found it
  await expect(row).not.toContainText('was 30');
});
