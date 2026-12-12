import { expect, test } from '@playwright/test';

test('範例影像進頁可顯示並可調窗寬', async ({ page }) => {
  await page.goto('/viewer');
  await page.getByRole('button', { name: '載入範例影像' }).click();

  const canvas = page.locator('[data-testid="viewer-viewport"] canvas');
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);

  const viewport = page.locator('[data-testid="viewer-viewport"]');
  const before = await viewport.screenshot();

  const widthSlider = page.getByLabel('窗寬');
  await expect(widthSlider).toBeVisible();
  await widthSlider.fill('200');

  const after = await viewport.screenshot();
  expect(after.equals(before)).toBe(false);
});

test('上傳 uncompressed fixture 可顯示影像', async ({ page }) => {
  await page.goto('/viewer');
  await page.setInputFiles('input[type="file"]', 'tests/fixtures/ct-uncompressed.dcm');
  await expect(page.locator('[data-testid="viewer-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });
});

test('MPEG 格式顯示明確不支援訊息與 UID', async ({ page }) => {
  await page.goto('/viewer');
  await page.setInputFiles('input[type="file"]', 'tests/fixtures/ct-mpeg2-negative.dcm');
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('不支援的 Transfer Syntax');
  await expect(alert).toContainText('1.2.840.10008.1.2.4.100');
});
