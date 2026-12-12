import { expect, test } from '@playwright/test';

test('跨工具頁沿用同一檔案，清除後各頁回到未選檔', async ({ page }) => {
  await page.goto('/tags');
  await page.setInputFiles('input[type="file"]', {
    name: 'shared-test.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from('fake-dicom-bytes-for-picker'),
  });
  await expect(page.getByText('選取檔案', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清除檔案' })).toBeVisible();
  await expect(page.locator('#pane-current-file')).toHaveText('shared-test.dcm');
  await expect(page.getByText('目前檔案：shared-test.dcm')).toHaveCount(0);

  // 跳到另一工具頁應自動沿用：Viewer 工具列收斂為三鈕，不再有中央拖放框與範例說明文字
  await page.goto('/viewer');
  await expect(page.getByText('選取檔案', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '載入範例檔案' })).toBeVisible();
  await expect(page.getByRole('button', { name: '清除檔案' })).toBeVisible();
  await expect(page.locator('#pane-current-file')).toHaveText('shared-test.dcm');
  await expect(page.getByText('目前檔案：shared-test.dcm')).toHaveCount(0);
  await expect(page.getByText('沒有檔案時可先看範例')).toHaveCount(0);

  // 清除後回到未選檔狀態
  await page.getByRole('button', { name: '清除檔案' }).click();
  await expect(page.locator('#pane-current-file')).toHaveText('no file loaded');
  await expect(page.getByRole('button', { name: '清除檔案' })).toHaveCount(0);

  // 其他頁也不再沿用到已清除的檔案
  await page.goto('/snap');
  await expect(page.getByText('將 .dcm 檔案拖到這裡')).toHaveCount(0);
  await expect(page.getByText('選取檔案', { exact: true })).toBeVisible();
});
