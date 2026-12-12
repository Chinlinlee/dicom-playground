// J2K 無損編碼器測試：Node 直接經 j2k.ts 動態載入 codec-openjpeg wasm2js 建置。
// 驗證 SOI codestream 標記、確定性與小尺寸 clamp；像素級 lossless 已由 spike（ffmpeg 解碼比對）證明，
// 套件自帶 J2KDecoder 對 4-component 有已知上游 bug，故不在此依賴它驗證。
import { describe, expect, it } from 'vitest';
import { encodeJ2kLossless, j2kDecompositions } from '../../src/lib/snap/j2k';

/** 漸層 RGBA：每像素 (x, y, x^y, 255)。 */
function gradientRgba(width: number, height: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = (x * 255) / Math.max(1, width - 1);
      rgba[i + 1] = (y * 255) / Math.max(1, height - 1);
      rgba[i + 2] = x ^ y;
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

describe('j2kDecompositions clamp', () => {
  it('依最短邊 floor(log2) 並 clamp 到 0..5', () => {
    expect(j2kDecompositions(1, 1)).toBe(0);
    expect(j2kDecompositions(63, 47)).toBe(5);
    expect(j2kDecompositions(512, 512)).toBe(5);
    expect(j2kDecompositions(64, 16)).toBe(4);
  });
});

describe('encodeJ2kLossless', () => {
  it('64x64 漸層：SOI 標記、長度 > 100 且兩次呼叫結果相同', async () => {
    const rgba = gradientRgba(64, 64);
    const first = await encodeJ2kLossless(rgba, 64, 64);
    expect(first[0]).toBe(0xff);
    expect(first[1]).toBe(0x4f);
    expect(first.length).toBeGreaterThan(100);

    const second = await encodeJ2kLossless(rgba, 64, 64);
    expect(second).toEqual(first);
  });

  it('63x47 奇數尺寸可編碼', async () => {
    const bytes = await encodeJ2kLossless(gradientRgba(63, 47), 63, 47);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0x4f);
    expect(bytes.length).toBeGreaterThan(2);
  });

  it('1x1 小圖可編碼（decomposition clamp 到 0）', async () => {
    const bytes = await encodeJ2kLossless(new Uint8Array([10, 20, 30, 255]), 1, 1);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0x4f);
    expect(bytes.length).toBeGreaterThan(2);
  });

  it('資料長度不符時拋出明確錯誤', async () => {
    await expect(encodeJ2kLossless(new Uint8Array(4), 2, 2)).rejects.toThrow('J2K');
  });
});
