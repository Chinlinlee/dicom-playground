import { describe, expect, it } from 'vitest';
import {
  applyWindowLevelToPixels,
  buildSnapFilename,
  isBlankPngData,
  type RasterizeFrame,
} from '../../src/lib/cornerstone/export';

function grayFrame(overrides: Partial<RasterizeFrame> = {}): RasterizeFrame {
  return {
    pixels: [0, 50, 100, 300],
    rows: 1,
    columns: 4,
    samplesPerPixel: 1,
    photometricMonochrome1: false,
    voiRange: { lower: 0, upper: 200 },
    rescaleSlope: 1,
    rescaleIntercept: 0,
    ...overrides,
  };
}

describe('applyWindowLevelToPixels', () => {
  it('窗寬窗位線性對映並 clamp 到 0–255', () => {
    const rgba = applyWindowLevelToPixels(grayFrame());
    expect([...rgba]).toEqual([
      0, 0, 0, 255,
      64, 64, 64, 255,
      128, 128, 128, 255,
      255, 255, 255, 255,
    ]);
  });

  it('負值低於窗寬下界 clamp 為 0', () => {
    const rgba = applyWindowLevelToPixels(grayFrame({ pixels: [-500, 0] , columns: 2 }));
    expect(rgba[0]).toBe(0);
    expect(rgba[4]).toBe(0);
  });

  it('套用 rescale slope/intercept 後再對映窗寬', () => {
    // (25*2+50)=100 → 100/200*255≈128；(0*2+50)=50 → 64
    const rgba = applyWindowLevelToPixels(
      grayFrame({ pixels: [0, 25], columns: 2, rescaleSlope: 2, rescaleIntercept: 50 }),
    );
    expect(rgba[0]).toBe(64);
    expect(rgba[4]).toBe(128);
  });

  it('MONOCHROME1 反轉灰階', () => {
    const rgba = applyWindowLevelToPixels(grayFrame({ photometricMonochrome1: true }));
    expect([...rgba]).toEqual([
      255, 255, 255, 255,
      191, 191, 191, 255,
      128, 128, 128, 255,
      0, 0, 0, 255,
    ]);
  });

  it('無 voiRange 時以該幀 min/max 對映', () => {
    const rgba = applyWindowLevelToPixels(
      grayFrame({ pixels: [10, 20, 30], columns: 3, voiRange: null }),
    );
    expect(rgba[0]).toBe(0);
    expect(rgba[8]).toBe(255);
    expect(rgba[4]).toBe(128);
  });

  it('彩色 spp>=3 原樣複製 RGB，spp=4 保留 alpha', () => {
    const rgba = applyWindowLevelToPixels(
      grayFrame({ pixels: [10, 20, 30, 128], rows: 1, columns: 1, samplesPerPixel: 4 }),
    );
    expect([...rgba]).toEqual([10, 20, 30, 128]);
  });

  it('彩色 spp=3 alpha 補 255', () => {
    const rgba = applyWindowLevelToPixels(
      grayFrame({ pixels: [200, 100, 50], rows: 1, columns: 1, samplesPerPixel: 3 }),
    );
    expect([...rgba]).toEqual([200, 100, 50, 255]);
  });
});

describe('isBlankPngData', () => {
  it('全黑為空白', () => {
    expect(isBlankPngData(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]))).toBe(true);
  });

  it('全白為空白', () => {
    expect(isBlankPngData(new Uint8ClampedArray([255, 255, 255, 255]))).toBe(true);
  });

  it('含中間灰階非空白', () => {
    expect(isBlankPngData(new Uint8ClampedArray([0, 0, 0, 255, 128, 128, 128, 255]))).toBe(false);
  });

  it('空資料為空白', () => {
    expect(isBlankPngData(new Uint8ClampedArray([]))).toBe(true);
  });
});

describe('buildSnapFilename', () => {
  it('只含 SOP UID 末 8 碼與幀序，不含病人欄位', () => {
    const name = buildSnapFilename({
      sopInstanceUid: '1.2.840.113619.2.55.12345678',
      frameIndex: 0,
    });
    expect(name).toBe('dicom-snap-12345678-frame1.png');
    expect(name).not.toContain('TEST');
    expect(name).not.toContain('FIXTURE');
    expect(name).not.toContain('^');
  });

  it('幀序為 1-based', () => {
    expect(buildSnapFilename({ sopInstanceUid: '9.9.9', frameIndex: 2 })).toBe(
      'dicom-snap-9.9.9-frame3.png',
    );
  });

  it('UID 缺失時以 unknown 代替，不丟錯', () => {
    expect(buildSnapFilename({ sopInstanceUid: null, frameIndex: 0 })).toBe(
      'dicom-snap-unknown-frame1.png',
    );
  });

  it('以 fixture SOP UID 組檔名符合 pattern 且不含 PatientName TEST^FIXTURE', () => {
    const name = buildSnapFilename({
      sopInstanceUid: '1.2.3.4.5.20260101',
      frameIndex: 0,
    });
    expect(name).toMatch(/^dicom-snap-[A-Za-z0-9.-]+-frame1\.png$/);
    expect(name).not.toContain('TEST^FIXTURE');
    expect(name).not.toContain('TEST');
  });
});
