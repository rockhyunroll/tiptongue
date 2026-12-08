import { expect, test as setup } from '@playwright/test';

// Finishes setup with the defaults (beginner, word cards, 5 words) and keeps the browser state for other tests.
setup('finish setup with the default choices', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('link', { name: 'Start without account' }).click();
  await page.getByRole('button', { name: 'Beginner', exact: true }).click();
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Word cards' }).click();
  await page.getByRole('button', { name: 'Use Word cards' }).click();
  await expect(page.getByRole('button', { name: '5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Start learning' }).click();
  await expect(page.getByRole('button', { name: 'Start today’s study' })).toBeVisible();
  await page.context().storageState({ path: 'playwright/.auth/onboarded.json', indexedDB: true });
});
