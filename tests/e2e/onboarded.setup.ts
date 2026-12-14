import { expect, test as setup } from '@playwright/test';

// Finishes setup with the defaults (beginner, word cards, 5 words) and keeps the browser state for other tests.
setup('finish setup with the default choices', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('link', { name: 'Start without account' }).click();
  await page.getByRole('button', { name: 'Beginner', exact: true }).click();
  await page.getByRole('group', { name: 'Input method' }).getByRole('button', { name: 'Word cards' }).click();
  await page.getByRole('button', { name: 'Use Word cards' }).click();
  await expect(page.getByTestId('goal')).toContainText('5 words a day');
  await page.getByRole('button', { name: 'Start learning' }).click();
  await expect(page.getByRole('button', { name: 'Start study' })).toBeVisible();
  // Browser state is per origin, so the build with videos on (another port) keeps its own copy.
  const file = setup.info().project.name === 'setup-videos' ? 'onboarded-videos' : 'onboarded';
  await page.context().storageState({ path: `playwright/.auth/${file}.json`, indexedDB: true });
});
