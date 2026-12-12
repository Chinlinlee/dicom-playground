import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('上傳 fixture 後匯出 PNG 預覽且檔名不含病人姓名', async ({ page }) => {
  await page.goto('/snap/');
  await page.setInputFiles('input[type="file"]', 'tests/fixtures/ct-uncompressed.dcm');

  await expect(page.locator('[data-testid="snap-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('alert')).toHaveCount(0);

  const exportButton = page.getByTestId('snap-export');
  await expect(exportButton).toBeEnabled();
  await exportButton.click();

  const preview = page.getByTestId('snap-preview');
  await expect(preview).toBeVisible({ timeout: 30_000 });
  const naturalWidth = await preview.evaluate((img: HTMLImageElement) => img.naturalWidth);
  expect(naturalWidth).toBeGreaterThan(0);

  const downloadLink = page.getByTestId('snap-download');
  await expect(downloadLink).toBeVisible();
  const downloadName = await downloadLink.getAttribute('download');
  expect(downloadName).toMatch(/^dicom-snap-[A-Za-z0-9.-]+-frame1\.png$/);
  expect(downloadName).not.toContain('TEST');
  expect(downloadName).not.toContain('FIXTURE');

  const [download] = await Promise.all([page.waitForEvent('download'), downloadLink.click()]);
  expect(download.suggestedFilename()).toMatch(/^dicom-snap-[A-Za-z0-9.-]+-frame1\.png$/);
  expect(download.suggestedFilename()).not.toContain('TEST');

  const path = await download.path();
  expect(path).toBeTruthy();
  const bytes = readFileSync(path as string);
  // PNG signature
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(bytes.length).toBeGreaterThan(100);
});

test('MPEG 格式在 Snap 頁顯示明確不支援訊息與 UID', async ({ page }) => {
  await page.goto('/snap/');
  await page.setInputFiles('input[type="file"]', 'tests/fixtures/ct-mpeg2-negative.dcm');
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await expect(alert).toContainText('不支援的 Transfer Syntax');
  await expect(alert).toContainText('1.2.840.10008.1.2.4.100');
  await expect(page.getByTestId('snap-preview')).toHaveCount(0);
});

test('拖放檔案到工具操作區可載入影像', async ({ page }) => {
  await page.goto('/snap/');
  const fixtureBase64 = readFileSync('tests/fixtures/ct-uncompressed.dcm').toString('base64');

  await page.locator('[data-testid="snap-viewport"]').evaluate((element, base64) => {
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

  await expect(page.locator('[data-testid="snap-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });
});
