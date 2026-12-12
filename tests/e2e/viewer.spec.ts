import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('範例影像進頁可顯示並可調窗寬', async ({ page }) => {
  await page.goto('/viewer');
  await page.getByRole('button', { name: '載入範例檔案' }).click();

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

test('拖放檔案到工具操作區可載入影像', async ({ page }) => {
  await page.goto('/viewer');
  const fixtureBase64 = readFileSync('tests/fixtures/ct-uncompressed.dcm').toString('base64');

  await page.locator('[data-testid="viewer-viewport"]').evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const file = new File([bytes.buffer as ArrayBuffer], 'dropped.dcm', {
      type: 'application/dicom',
    });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    element.dispatchEvent(
      new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer }),
    );
    element.dispatchEvent(
      new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }),
    );
    element.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }),
    );
  }, fixtureBase64);

  await expect(page.locator('[data-testid="viewer-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });
});
