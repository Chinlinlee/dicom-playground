import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

function textValue(text: string, pad: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length % 2 === 0) return bytes;
  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = pad.charCodeAt(0);
  return padded;
}

function uint16Value(num: number): Uint8Array {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, num, true);
  return bytes;
}

function element(group: number, elem: number, vr: string, value: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + value.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, elem, true);
  out[4] = vr.charCodeAt(0);
  out[5] = vr.charCodeAt(1);
  view.setUint16(6, value.length, true);
  out.set(value, 8);
  return out;
}

/** 最小 Explicit VR Little Endian DICOM（與單元測試 builder 同形狀）。 */
function buildDicom(): Buffer {
  const tsUid = '1.2.840.10008.1.2.1';
  const sopInstanceUid = '1.2.3.4.100.1';
  const metaRest = Buffer.concat([
    element(0x0002, 0x0002, 'UI', textValue('1.2.840.10008.5.1.4.1.1.2', '\0')),
    element(0x0002, 0x0003, 'UI', textValue(sopInstanceUid, '\0')),
    element(0x0002, 0x0010, 'UI', textValue(tsUid, '\0')),
  ]);
  const groupLength = new Uint8Array(4);
  new DataView(groupLength.buffer).setUint32(0, metaRest.length, true);
  const meta = Buffer.concat([element(0x0002, 0x0000, 'UL', groupLength), metaRest]);

  const datasetParts = [
    element(0x0008, 0x0018, 'UI', textValue(sopInstanceUid, '\0')),
    element(0x0008, 0x0060, 'CS', textValue('CT', ' ')),
    element(0x0008, 0x1030, 'LO', textValue('CHESTROUTINE', ' ')),
    element(0x0010, 0x0010, 'PN', textValue('TEST^FIXTURE', ' ')),
    element(0x0010, 0x0020, 'LO', textValue('TEST001', ' ')),
    element(0x0020, 0x000d, 'UI', textValue('1.2.3.4.100', '\0')),
    element(0x0020, 0x000e, 'UI', textValue('1.2.3.4.100.1.1', '\0')),
    element(0x0028, 0x0010, 'US', uint16Value(2)),
    element(0x0028, 0x0011, 'US', uint16Value(3)),
  ];
  datasetParts.sort((a, b) => {
    const av = new DataView(a.buffer, a.byteOffset);
    const bv = new DataView(b.buffer, b.byteOffset);
    const ag = av.getUint16(0, true);
    const bg = bv.getUint16(0, true);
    if (ag !== bg) return ag - bg;
    return av.getUint16(2, true) - bv.getUint16(2, true);
  });

  const head = new Uint8Array(132);
  head[128] = 0x44;
  head[129] = 0x49;
  head[130] = 0x43;
  head[131] = 0x4d;
  return Buffer.concat([head, meta, ...datasetParts]);
}

test('上傳最小 DICOM 後 TransferSyntax UID、Modality 可見，搜尋可收窄列', async ({ page }) => {
  await page.goto('/tags');
  await page.setInputFiles('input[type="file"]', {
    name: 'minimal.dcm',
    mimeType: 'application/dicom',
    buffer: buildDicom(),
  });

  // Transfer Syntax UID 與名稱可見（關鍵欄位區）
  await expect(page.getByText('1.2.840.10008.1.2.1').first()).toBeVisible();
  await expect(page.getByText(/Explicit VR Little Endian/)).toBeVisible();
  // 未壓縮格式不應有「壓縮格式」徽章（exact 比對徽章本身，避開頁面靜態說明文字）
  await expect(page.getByText('壓縮格式', { exact: true })).toHaveCount(0);

  // Modality 關鍵欄位與表格列可見
  await expect(page.getByText('(0008,0060)').first()).toBeVisible();
  const tableRows = page.locator('table tbody tr');
  await expect(tableRows).toHaveCount(12);

  // 複製按鈕存在且可點（剪貼簿內容不作斷言，避免權限差異 flaky）
  const copyButtons = page.getByRole('button', { name: /^複製 \(0008,0060\)/ });
  await expect(copyButtons.first()).toBeVisible();
  await copyButtons.first().click();

  // 搜尋依值關鍵字收窄：只剩 StudyDescription 列
  const search = page.getByPlaceholder(/tag 編號/);
  await search.fill('CHESTROUTINE');
  await expect(tableRows).toHaveCount(1);
  await expect(page.getByText('CHESTROUTINE')).toBeVisible();

  // 搜尋依 tag 編號：Modality 列重新出現於表格
  await search.fill('00080060');
  await expect(tableRows).toHaveCount(1);
  await expect(page.locator('table').getByText('CT', { exact: true })).toBeVisible();

  // 清空搜尋回復全部列
  await search.fill('');
  await expect(tableRows).toHaveCount(12);
});

test('非 DICOM 檔案顯示明確解析錯誤原因，不顯示假標籤', async ({ page }) => {
  await page.goto('/tags');
  await page.setInputFiles('input[type="file"]', {
    name: 'not-dicom.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from('this is not a dicom file at all'),
  });
  await expect(page.getByRole('alert')).toContainText('無法解析 DICOM 檔案');
  await expect(page.locator('table')).toHaveCount(0);
});

test('拖放檔案到工具操作區可列出關鍵欄位', async ({ page }) => {
  await page.goto('/tags');
  const fixtureBase64 = readFileSync('tests/fixtures/ct-uncompressed.dcm').toString('base64');

  // 派發在根容器內的「選取檔案」label 上，事件才會冒泡經過工具區根 div 的拖放 handler
  await page.getByText('選取檔案', { exact: true }).evaluate((element, base64) => {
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

  await expect(page.locator('section[aria-label="關鍵欄位"]')).toBeVisible({ timeout: 30_000 });
});
