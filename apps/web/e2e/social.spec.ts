import { expect, test } from '@playwright/test';

// These tests stub the API, so only the web app needs to be running.
const API = process.env.E2E_API_URL ?? 'http://localhost:4000';

const stub = (page: import('@playwright/test').Page, providers: unknown) =>
  // The app sends cookies with API calls, so a browser only accepts the answer if it names the page's origin (a wildcard is refused).
  page.route(`${API}/api/auth/providers`, (route) => route.fulfill({
    json: { email: false, ...(providers as object) },
    headers: { 'access-control-allow-origin': route.request().headers().origin ?? '*', 'access-control-allow-credentials': 'true' },
  }));

test('shows no social section when no provider is configured', async ({ page }) => {
  await stub(page, { google: null, apple: null });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play as guest' })).toBeVisible();
  await expect(page.getByLabel('Social sign-in')).toHaveCount(0);
});

test('shows only the configured provider', async ({ page }) => {
  await stub(page, { google: null, apple: { clientId: 'com.example.web', redirectURI: 'http://localhost:3000' } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Continue with Apple' })).toBeVisible();
  await expect(page.getByTestId('google-button')).toHaveCount(0);
});

test('the login screen renders (regression: the app used to hang on the loading dice)', async ({ page }) => {
  await stub(page, { google: null, apple: null });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Play Ludomania' })).toBeVisible({ timeout: 10_000 });
});
