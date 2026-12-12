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
    // 終端 pane 版型 h1 帶 "$ " 前綴（Task 16），比對標題文字包含即可
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading);

    const title = await page.title();
    expect(title).toContain('DICOM Playground');
    expect(titles.has(title)).toBe(false);
    titles.add(title);

    // 免責聲明在工具區內、第一個控制元件正上方（Task 16 版型：免責句是 pane 內元素）
    const disclaimer = page.getByText(/不用於診斷/);
    const toolArea = page.getByLabel('工具操作區');
    await expect(disclaimer).toBeVisible();
    const dBox = await disclaimer.boundingBox();
    const cBox = await toolArea.locator('button, input').first().boundingBox();
    expect(dBox).not.toBeNull();
    expect(cBox).not.toBeNull();
    expect(dBox!.y).toBeLessThan(cBox!.y);

    // 滿版不溢出：頁面寬度不超過 viewport，所有 pane 完整落在畫面內（Task 18 截斷迴歸）
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      panes: Array.from(document.querySelectorAll('.term-pane')).map((p) => {
        const r = p.getBoundingClientRect();
        return { right: r.right, bottom: r.bottom };
      }),
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
    for (const pane of overflow.panes) {
      expect(pane.right).toBeLessThanOrEqual(overflow.innerWidth);
      expect(pane.bottom).toBeLessThanOrEqual(overflow.innerHeight);
    }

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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('DICOM，輕鬆搞定。');
  expect(await page.locator('details').count()).toBeGreaterThanOrEqual(2);
  const ldJson = await page.locator('script[type="application/ld+json"]').textContent();
  expect(ldJson).toContain('WebSite');
});
