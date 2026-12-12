import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { parseDicom } from '../../src/lib/dicom/parse';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  const typeBytes = new TextEncoder().encode(type);
  const crcInput = new Uint8Array(typeBytes.length + data.length);
  crcInput.set(typeBytes);
  crcInput.set(data, typeBytes.length);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(crcInput));
  return Buffer.concat([len, typeBytes, data, crc]);
}

function makePng(width: number, height: number, shade: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = shade;
      raw[rowStart + 2 + x * 3] = shade;
      raw[rowStart + 3 + x * 3] = shade;
    }
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

async function downloadZip(page: Page): Promise<Uint8Array> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: /下載 zip/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('faker-dicom.zip');
  const path = await download.path();
  expect(path).toBeTruthy();
  return readFileSync(path!);
}

test('預設值產生 zip，下載檔可丟回 Viewer 顯示', async ({ page }) => {
  await page.goto('/faker');
  await page.getByRole('button', { name: /產生假 DICOM/ }).click();
  await expect(page.getByRole('link', { name: /下載 zip（1 個 DICOM）/ })).toBeVisible({
    timeout: 30_000,
  });

  const zipBytes = await downloadZip(page);
  const entries = unzipSync(zipBytes);
  const names = Object.keys(entries);
  expect(names).toHaveLength(1);
  expect(names[0]).toMatch(/\/1\.dcm$/);
  const summary = parseDicom(entries[names[0]]);
  expect(summary.transferSyntaxUid).toBe('1.2.840.10008.1.2.4.50');
  expect(summary.patientId).toMatch(/^FAKE/);

  // 閉環：產生檔丟回 Viewer
  await page.goto('/viewer');
  await page.setInputFiles('input[type="file"]', {
    name: 'generated.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from(entries[names[0]]),
  });
  await expect(page.getByLabel('窗寬')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('上傳圖片模式一圖一 Instance 且排序即 InstanceNumber 順序', async ({ page }) => {
  await page.goto('/faker');
  await page.getByLabel(/上傳圖片序列/).click();
  await page.setInputFiles('[aria-label="上傳圖片"]', [
    { name: 'a.png', mimeType: 'image/png', buffer: makePng(2, 2, 80) },
    { name: 'b.png', mimeType: 'image/png', buffer: makePng(3, 3, 160) },
  ]);
  await expect(page.getByText('a.png')).toBeVisible();

  // 把 a（2x2）往後移一格：順序變 b、a
  await page.locator('li', { hasText: 'a.png' }).getByRole('button', { name: '→' }).click();

  await page.getByRole('button', { name: /產生假 DICOM/ }).click();
  await expect(page.getByRole('link', { name: /下載 zip（2 個 DICOM）/ })).toBeVisible({
    timeout: 30_000,
  });

  const entries = unzipSync(await downloadZip(page));
  const byInstance = new Map<string, { columns: number | null }>();
  for (const [name, bytes] of Object.entries(entries)) {
    const base = name.split('/').pop()!;
    byInstance.set(base, { columns: parseDicom(bytes).columns });
  }
  expect(byInstance.size).toBe(2);
  expect(byInstance.get('1.dcm')?.columns).toBe(3); // b.png 在前 → InstanceNumber 1
  expect(byInstance.get('2.dcm')?.columns).toBe(2);
});
