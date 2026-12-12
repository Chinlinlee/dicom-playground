import { expect, test } from '@playwright/test';

test('跨工具頁沿用同一檔案，清除後各頁回到未選檔', async ({ page }) => {
  await page.goto('/tags');
  await page.setInputFiles('input[type="file"]', {
    name: 'shared-test.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from('fake-dicom-bytes-for-picker'),
  });
  await expect(page.getByText('目前檔案：shared-test.dcm')).toBeVisible();
  await expect(page.getByText(/已選取 shared-test\.dcm/)).toBeVisible();

  // 跳到另一工具頁應自動沿用
  await page.goto('/viewer');
  await expect(page.getByText('目前檔案：shared-test.dcm')).toBeVisible();

  // 清除後回到未選檔狀態
  await page.getByRole('button', { name: '清除檔案' }).click();
  await expect(page.getByText('將 .dcm 檔案拖到這裡')).toBeVisible();

  // 其他頁也不再沿用到已清除的檔案
  await page.goto('/snap');
  await expect(page.getByText('將 .dcm 檔案拖到這裡')).toBeVisible();
});
