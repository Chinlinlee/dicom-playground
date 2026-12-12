import { expect, test } from '@playwright/test';

const SUPPORTED_FIXTURES = [
  { file: 'ct-uncompressed.dcm', wasm: null },
  { file: 'ct-implicit-vr-le.dcm', wasm: null },
  { file: 'ct-explicit-vr-be.dcm', wasm: null },
  { file: 'ct-deflated-explicit-vr-le.dcm', wasm: null },
  { file: 'ct-rle-lossless.dcm', wasm: null },
  { file: 'ct-jpeg-baseline.dcm', wasm: 'libjpegturbowasm_decode.wasm' },
  // Extended (Process 2/4) 在 Cornerstone 走內建 JS decoder，不載 WASM（實測無 /cs-wasm/ 請求）
  { file: 'ct-jpeg-extended.dcm', wasm: null },
  { file: 'ct-jpeg-lossless.dcm', wasm: null },
  { file: 'ct-jpegls-lossless.dcm', wasm: 'charlswasm_decode.wasm' },
  { file: 'ct-jpegls-nearlossless.dcm', wasm: 'charlswasm_decode.wasm' },
  { file: 'ct-jpeg2000-lossless.dcm', wasm: 'openjpegwasm_decode.wasm' },
  { file: 'ct-jpeg2000-lossy.dcm', wasm: 'openjpegwasm_decode.wasm' },
  { file: 'ct-htj2k-lossless.dcm', wasm: 'openjphjs.wasm' },
  { file: 'ct-htj2k-lossy.dcm', wasm: 'openjphjs.wasm' },
] as const;

for (const { file, wasm } of SUPPORTED_FIXTURES) {
  test(`格式矩陣：${file} 可顯示`, async ({ page }) => {
    const wasmRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/cs-wasm/')) wasmRequests.push(request.url());
    });

    await page.goto('/viewer');
    const startedAt = Date.now();
    await page.setInputFiles('input[type="file"]', `tests/fixtures/${file}`);
    await expect(page.locator('[data-testid="viewer-viewport"] canvas')).toBeVisible({
      timeout: 30_000,
    });
    // 解碼完成訊號：窗寬控制出現（canvas 元素在解碼前即存在，不能只看 canvas）
    await expect(page.getByLabel('窗寬')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
    // 首次解碼時間（本機 headless 僅供參考，完整數據見 issue 紀錄）
    console.log(`${file} time-to-canvas: ${Date.now() - startedAt}ms wasmRequests=${wasmRequests.length}`);

    if (wasm) {
      expect(wasmRequests.some((url) => url.includes(wasm)), wasm).toBe(true);
    } else {
      expect(wasmRequests, '此格式不應載入 WASM codec').toHaveLength(0);
    }
  });
}

test('多幀 fixture 可切換幀', async ({ page }) => {
  await page.goto('/viewer');
  await page.setInputFiles('input[type="file"]', 'tests/fixtures/ct-multiframe-3.dcm');
  await expect(page.locator('[data-testid="viewer-viewport"] canvas')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('第 1 / 共 3 幀')).toBeVisible();

  const viewport = page.locator('[data-testid="viewer-viewport"]');
  const frame1 = await viewport.screenshot();
  await page.getByRole('button', { name: '下一幀' }).click();
  await expect(page.getByText('第 2 / 共 3 幀')).toBeVisible();
  const frame2 = await viewport.screenshot();
  expect(frame2.equals(frame1)).toBe(false);

  await page.getByRole('button', { name: '下一幀' }).click();
  await expect(page.getByText('第 3 / 共 3 幀')).toBeVisible();
  await expect(page.getByRole('button', { name: '下一幀' })).toBeDisabled();
});
