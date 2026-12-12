import { expect, test } from '@playwright/test';

const toolPages = [
  { path: '/viewer', heading: '線上 DICOM Viewer' },
  { path: '/tags', heading: 'DICOM 標籤檢視器' },
  { path: '/snap', heading: 'DICOM 截圖匯出' },
  { path: '/faker', heading: '假 DICOM 產生器' },
];

const titles = new Set<string>();

for (const { path, heading } of toolPages) {
  test(`${path} thick page 版型`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);

    const title = await page.title();
    expect(title).toContain('DICOM Playground');
    expect(titles.has(title)).toBe(false);
    titles.add(title);

    // 免責聲明在工具區正上方（DOM 位置 + 座標順序）
    const disclaimer = page.getByText(/非醫療器材/);
    const toolArea = page.getByLabel('工具操作區');
    await expect(disclaimer.first()).toBeVisible();
    const dBox = await disclaimer.first().boundingBox();
    const tBox = await toolArea.boundingBox();
    expect(dBox).not.toBeNull();
    expect(tBox).not.toBeNull();
    expect(dBox!.y).toBeLessThan(tBox!.y);

    // FAQ 以 details 靜態呈現、JSON-LD 存在、canonical 正確
    expect(await page.locator('details').count()).toBeGreaterThanOrEqual(2);
    const ldJson = await page.locator('script[type="application/ld+json"]').textContent();
    expect(ldJson).toContain('@context');
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical).toMatch(/^https:\/\/dicom-playground\.chin0\.com/);
    expect(canonical).toContain(path);
  });
}

test('首頁含 JSON-LD 與 FAQ', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('DICOM Playground');
  expect(await page.locator('details').count()).toBeGreaterThanOrEqual(2);
  const ldJson = await page.locator('script[type="application/ld+json"]').textContent();
  expect(ldJson).toContain('WebSite');
});
