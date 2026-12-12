// Snap 編碼純邏輯測試：品質 clamp、MIME 對映、Worker 訊息組裝、主執行緒回退編碼。
// Worker 本體（OffscreenCanvas）無法在 Node 執行，此處只驗訊息形狀與回退路徑。
import { describe, expect, it } from 'vitest';
import {
  buildEncodeRequest,
  type ImageDataLike,
  clampJpegQuality,
  encodeImage,
  encodeOnCanvas,
  formatToMime,
  J2K_NO_MIME_ERROR,
  type CanvasFactory,
  type CanvasLike,
} from '../../src/lib/snap/encode';

describe('clampJpegQuality', () => {
  it('未給 / null / NaN 時預設 95', () => {
    expect(clampJpegQuality()).toBe(95);
    expect(clampJpegQuality(undefined)).toBe(95);
    expect(clampJpegQuality(null)).toBe(95);
    expect(clampJpegQuality(Number.NaN)).toBe(95);
  });

  it('clamp 到 10–100', () => {
    expect(clampJpegQuality(0)).toBe(10);
    expect(clampJpegQuality(5)).toBe(10);
    expect(clampJpegQuality(10)).toBe(10);
    expect(clampJpegQuality(50)).toBe(50);
    expect(clampJpegQuality(95)).toBe(95);
    expect(clampJpegQuality(100)).toBe(100);
    expect(clampJpegQuality(150)).toBe(100);
  });
});

describe('formatToMime', () => {
  it('png / jpeg 對映正確 MIME', () => {
    expect(formatToMime('png')).toBe('image/png');
    expect(formatToMime('jpeg')).toBe('image/jpeg');
  });

  it('j2k 是裸 codestream 無 MIME，拋出錯誤', () => {
    expect(() => formatToMime('j2k')).toThrow(J2K_NO_MIME_ERROR);
  });
});

describe('buildEncodeRequest', () => {
  it('帶入尺寸、格式與 clamp 後品質，並複製 RGBA', () => {
    const source = new Uint8ClampedArray([255, 0, 0, 255]);
    const request = buildEncodeRequest(source, 1, 1, { format: 'jpeg', jpegQuality: 999 }, 42);

    expect(request).toMatchObject({ id: 42, width: 1, height: 1, format: 'jpeg', jpegQuality: 100 });
    expect(request.rgba).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(request.rgba)).toEqual(new Uint8Array([255, 0, 0, 255]));
    // 必須是複製：改來源不得影響已組裝訊息
    source[0] = 0;
    expect(new Uint8Array(request.rgba)[0]).toBe(255);
  });

  it('未給品質時預設 95、未給 id 時自動遞增', () => {
    const a = buildEncodeRequest(new Uint8Array(4), 1, 1, { format: 'png' });
    const b = buildEncodeRequest(new Uint8Array(4), 1, 1, { format: 'png' });
    expect(a.jpegQuality).toBe(95);
    expect(b.id).toBe(a.id + 1);
  });
});

/** 記錄 putImageData 與 toBlob 參數的 fake canvas。 */
function fakeCanvasFactory(blob: Blob) {
  const seen = { imageData: undefined as unknown, type: undefined as string | undefined, quality: undefined as number | undefined };
  const factory: CanvasFactory = (width, height) => {
    const canvas: CanvasLike = {
      width,
      height,
      getContext: () => ({
        putImageData: (data: ImageDataLike) => {
          seen.imageData = data;
        },
      }),
      toBlob: (callback, type, quality) => {
        seen.type = type;
        seen.quality = quality;
        callback(blob);
      },
    };
    return canvas;
  };
  return { seen, factory };
}

describe('encodeOnCanvas 回退路徑', () => {
  it('jpeg：以 clamp 後品質/100 與 image/jpeg 編碼，並寫入像素', async () => {
    const blob = new Blob(['fake-jpeg'], { type: 'image/jpeg' });
    const { seen, factory } = fakeCanvasFactory(blob);

    const result = await encodeOnCanvas(
      new Uint8ClampedArray([1, 2, 3, 255]),
      1,
      1,
      { format: 'jpeg', jpegQuality: 50 },
      factory,
    );

    expect(result).toBe(blob);
    expect(seen.type).toBe('image/jpeg');
    expect(seen.quality).toBeCloseTo(0.5);
    const imageData = seen.imageData as { data: Uint8ClampedArray };
    expect(imageData.data).toEqual(new Uint8ClampedArray([1, 2, 3, 255]));
  });

  it('png：不帶品質參數', async () => {
    const blob = new Blob(['fake-png'], { type: 'image/png' });
    const { seen, factory } = fakeCanvasFactory(blob);

    await expect(
      encodeOnCanvas(new Uint8Array(4), 1, 1, { format: 'png' }, factory),
    ).resolves.toBe(blob);
    expect(seen.type).toBe('image/png');
    expect(seen.quality).toBeUndefined();
  });

  it('j2k：canvas 路徑無 MIME 故拋錯（實際編碼走 j2k.ts）', async () => {
    const { factory } = fakeCanvasFactory(new Blob([]));
    await expect(
      encodeOnCanvas(new Uint8Array(4), 1, 1, { format: 'j2k' }, factory),
    ).rejects.toThrow(J2K_NO_MIME_ERROR);
  });

  it('canvas.toBlob 回 null 時 reject', async () => {
    const factory: CanvasFactory = (width, height) => ({
      width,
      height,
      getContext: () => ({ putImageData: () => {} }),
      toBlob: (callback) => callback(null),
    });
    await expect(
      encodeOnCanvas(new Uint8Array(4), 1, 1, { format: 'png' }, factory),
    ).rejects.toThrow();
  });
});

describe('encodeImage', () => {
  it('Node 環境（無 Worker）：退回主執行緒 canvas', async () => {
    const blob = new Blob(['fake'], { type: 'image/png' });
    const { factory } = fakeCanvasFactory(blob);
    await expect(
      encodeImage(new Uint8Array(4), 1, 1, { format: 'png' }, { createCanvas: factory }),
    ).resolves.toBe(blob);
  });

  it('j2k：Node 無 Worker 時退回主執行緒 j2k.ts，產出 codestream Blob', async () => {
    const blob = await encodeImage(new Uint8Array([10, 20, 30, 255]), 1, 1, { format: 'j2k' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0x4f);
    expect(bytes.length).toBeGreaterThan(2);
  });

  it('Worker 工廠拋錯時退回主執行緒 canvas', async () => {
    const blob = new Blob(['fake'], { type: 'image/png' });
    const { factory } = fakeCanvasFactory(blob);
    await expect(
      encodeImage(
        new Uint8Array(4),
        1,
        1,
        { format: 'png' },
        {
          createWorker: () => {
            throw new Error('無法建立 Worker');
          },
          createCanvas: factory,
        },
      ),
    ).resolves.toBe(blob);
  });
});
