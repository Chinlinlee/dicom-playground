import { expect, test } from '@playwright/test';

test('首頁顯示標題', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DICOM Playground' })).toBeVisible();
});
