import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';

/** 等待 viewer canvas 建立（handle 已建立，可開始批次）。 */
async function waitForViewerCanvas(page: Page) {
  await page.waitForFunction(
    () => document.querySelector('[data-testid="snap-viewport"] canvas') !== null,
    undefined,
    { timeout: 30_000 },
  );
}

/** 以原生 setter 設定 range input 並觸發 input 事件（React 受控元件需要）。 */
async function setRangeValue(page: Page, testId: string, value: string) {
  await page.getByTestId(testId).evaluate((element, next) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      'value',
    )?.set;
    setter?.call(input, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** 點擊下載連結並回傳 bytes 與建議檔名。 */
async function downloadBytes(page: Page, testId: string) {
  const link = page.getByTestId(testId);
  await expect(link).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const path = await download.path();
  expect(path).toBeTruthy();
  return { bytes: readFileSync(path as string), filename: download.suggestedFilename() };
}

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

test('單檔 JPEG：品質滑桿改變輸出位元組', async ({ page }) => {
  await page.goto('/snap/');
  await page.locator('input[type="file"]').first().setInputFiles('tests/fixtures/ct-uncompressed.dcm');
  await expect(page.locator('[data-testid="snap-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });

  await page.getByTestId('snap-single-format-jpeg').check();
  const quality = page.getByTestId('snap-single-quality');
  await expect(quality).toBeVisible();
  await expect(quality).toHaveValue('95');

  await page.getByTestId('snap-export').click();
  const first = await downloadBytes(page, 'snap-download');
  expect([...first.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  expect(first.filename).toMatch(/\.jpg$/);

  await setRangeValue(page, 'snap-single-quality', '40');
  await expect(quality).toHaveValue('40');
  await page.getByTestId('snap-export').click();
  const second = await downloadBytes(page, 'snap-download');
  expect([...second.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  expect(second.bytes.length).not.toEqual(first.bytes.length);
  expect(Buffer.compare(second.bytes, first.bytes)).not.toEqual(0);
});

test('單檔 J2K：下載 bytes 以 0xFF4F 開頭且檔名為 .j2k', async ({ page }) => {
  await page.goto('/snap/');
  await page.locator('input[type="file"]').first().setInputFiles('tests/fixtures/ct-uncompressed.dcm');
  await expect(page.locator('[data-testid="snap-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });

  await page.getByTestId('snap-single-format-j2k').check();
  await page.getByTestId('snap-export').click();

  await expect(page.getByTestId('snap-j2k-note')).toBeVisible({ timeout: 30_000 });
  const { bytes, filename } = await downloadBytes(page, 'snap-download');
  expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0x4f]);
  expect(filename).toMatch(/\.j2k$/);
  expect(bytes.length).toBeGreaterThan(100);
});

test('批次全部幀與只轉首幀：zip 項目數與命名正確', async ({ page }) => {
  await page.goto('/snap/');
  await waitForViewerCanvas(page);
  await page.getByTestId('snap-batch-files').setInputFiles([
    'tests/fixtures/ct-multiframe-3.dcm',
    'tests/fixtures/ct-uncompressed.dcm',
  ]);
  await page.getByTestId('snap-batch-start').click();
  const { bytes } = await downloadBytes(page, 'snap-batch-download');
  const names = Object.keys(unzipSync(new Uint8Array(bytes)));
  expect(names).toHaveLength(4);
  expect(new Set(names).size).toBe(4);
  for (const name of names) {
    expect(name).toMatch(/^\d{4,}-dicom-snap-[A-Za-z0-9.-]+-frame\d+\.png$/);
    expect(name).not.toContain('TEST');
    expect(name).not.toContain('FIXTURE');
  }

  // 只轉首幀（全新頁面）
  await page.goto('/snap/');
  await waitForViewerCanvas(page);
  await page.getByTestId('snap-batch-files').setInputFiles([
    'tests/fixtures/ct-multiframe-3.dcm',
    'tests/fixtures/ct-uncompressed.dcm',
  ]);
  await page.getByTestId('snap-batch-frames-first').check();
  await page.getByTestId('snap-batch-start').click();
  const firstOnly = await downloadBytes(page, 'snap-batch-download');
  const firstNames = Object.keys(unzipSync(new Uint8Array(firstOnly.bytes)));
  expect(firstNames).toHaveLength(2);
});

test('批次錯誤隔離：不支援 TS 檔案標記錯誤且其餘檔案完成', async ({ page }) => {
  await page.goto('/snap/');
  await waitForViewerCanvas(page);
  await page.getByTestId('snap-batch-files').setInputFiles([
    'tests/fixtures/ct-multiframe-3.dcm',
    'tests/fixtures/ct-mpeg2-negative.dcm',
  ]);
  await page.getByTestId('snap-batch-start').click();
  await expect(page.getByTestId('snap-batch-download')).toBeVisible({ timeout: 30_000 });

  const status = page.getByTestId('snap-batch-status-1');
  await expect(status).toContainText('錯誤');
  await expect(status).toContainText('1.2.840.10008.1.2.4.100');
  await expect(page.getByTestId('snap-batch-status-0')).toContainText('完成');

  const { bytes } = await downloadBytes(page, 'snap-batch-download');
  expect(Object.keys(unzipSync(new Uint8Array(bytes)))).toHaveLength(3);
});

test('批次取消：取消後無下載連結且至少一項已取消', async ({ page }) => {
  await page.goto('/snap/');
  await waitForViewerCanvas(page);
  const buffer = readFileSync('tests/fixtures/ct-multiframe-3.dcm');
  const copies = ['a.dcm', 'b.dcm', 'c.dcm', 'd.dcm', 'e.dcm', 'f.dcm'].map((name) => ({
    name,
    buffer,
    mimeType: 'application/dicom',
  }));
  await page.getByTestId('snap-batch-files').setInputFiles(copies);
  await page.getByTestId('snap-batch-start').click();
  await expect(page.getByTestId('snap-batch-status-0')).toContainText('處理中', {
    timeout: 30_000,
  });
  await page.getByTestId('snap-batch-cancel').click();

  await expect(page.getByTestId('snap-batch-status-1')).toContainText('已取消', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('snap-batch-download')).toHaveCount(0);
});

test('批次隔離：不發出共用檔案事件且不寫入 IndexedDB 共用儲存', async ({ page }) => {
  await page.goto('/snap/');
  await waitForViewerCanvas(page);
  await page.evaluate(() => {
    // 測試儀表化邊界：window 上附加計數屬性
    const w = window as unknown as { __snapBatchEventCount: number };
    w.__snapBatchEventCount = 0;
    window.addEventListener('dicom-playground:current-file', () => {
      w.__snapBatchEventCount += 1;
    });
  });
  await page.getByTestId('snap-batch-files').setInputFiles([
    'tests/fixtures/ct-multiframe-3.dcm',
    'tests/fixtures/ct-uncompressed.dcm',
  ]);
  await page.getByTestId('snap-batch-start').click();
  await expect(page.getByTestId('snap-batch-download')).toBeVisible({ timeout: 30_000 });

  const eventCount = await page.evaluate(() => {
    // 測試儀表化邊界：window 上附加計數屬性
    const w = window as unknown as { __snapBatchEventCount: number };
    return w.__snapBatchEventCount;
  });
  expect(eventCount).toBe(0);

  const storedCount = await page.evaluate(async () => {
    try {
      const opened = Promise.withResolvers<IDBDatabase | null>();
      const openRequest = indexedDB.open('dicom-playground');
      openRequest.onsuccess = () => opened.resolve(openRequest.result);
      openRequest.onerror = () => opened.reject(openRequest.error);
      openRequest.onupgradeneeded = () => {
        openRequest.result.close();
        opened.resolve(null);
      };
      const db = await opened.promise;
      if (!db) return 0;
      if (!db.objectStoreNames.contains('current-file')) {
        db.close();
        return 0;
      }
      const counted = Promise.withResolvers<number>();
      const tx = db.transaction('current-file', 'readonly');
      const countRequest = tx.objectStore('current-file').count();
      countRequest.onsuccess = () => counted.resolve(countRequest.result);
      countRequest.onerror = () => counted.reject(countRequest.error);
      const count = await counted.promise;
      db.close();
      return count;
    } catch {
      return 0;
    }
  });
  expect(storedCount).toBe(0);
});
