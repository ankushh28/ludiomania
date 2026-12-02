import { expect, test } from '@playwright/test';
import { adminSession, API, authHeader, newGuest, signIn } from './support/session';

test('a player joins a free tournament and leaves it again', async ({ page, request }) => {
  const admin = await adminSession(request);
  const name = `E2E Cup ${Date.now()}`;
  const made = await request.post(`${API}/api/admin/tournaments`, {
    headers: authHeader(admin),
    data: { name, size: 4, entryFee: 0, startsAt: new Date(Date.now() + 3_600_000).toISOString() },
  });
  expect(made.status()).toBe(201);

  await signIn(page, await newGuest(request));
  await page.goto('/tournaments');
  const card = page.locator('div', { has: page.getByRole('link', { name, exact: true }) }).filter({ has: page.getByRole('button', { name: 'Join' }) }).last();
  await expect(card).toContainText('0/4');
  await card.getByRole('button', { name: 'Join' }).click();
  await expect(card).toContainText('1/4');
  await card.getByRole('button', { name: 'Leave' }).click();
  await expect(card).toContainText('0/4');

  await request.post(`${API}/api/admin/tournaments/${(await made.json()).id}/cancel`, { headers: authHeader(admin), data: {} });
});

test('a tournament page opens from the list and shows its bracket details', async ({ page, request }) => {
  const admin = await adminSession(request);
  const name = `E2E Detail ${Date.now()}`;
  const made = await request.post(`${API}/api/admin/tournaments`, {
    headers: authHeader(admin),
    data: { name, size: 8, entryFee: 0, startsAt: new Date(Date.now() + 3_600_000).toISOString() },
  });
  await signIn(page, await newGuest(request));
  await page.goto('/tournaments');
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page).toHaveURL(/\/tournaments\/[a-f0-9]{24}/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await request.post(`${API}/api/admin/tournaments/${(await made.json()).id}/cancel`, { headers: authHeader(admin), data: {} });
});
