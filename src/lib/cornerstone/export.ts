// Snap 純邏輯：將當前幀像素套窗寬窗位後轉 RGBA、檢查全黑/全白、組安全檔名。
// 不依賴 DOM/WebGL，可單元測試；呼叫端負責把 RGBA 放進 canvas 轉 PNG。

/** 一幀的原始像素與詮釋資訊（與 ViewerHandle.getCurrentFrame 回傳對齊）。 */
export interface RasterizeFrame {
  pixels: ArrayLike<number>;
  rows: number;
  columns: number;
  samplesPerPixel: number;
  photometricMonochrome1: boolean;
  voiRange: { lower: number; upper: number } | null;
  rescaleSlope: number;
  rescaleIntercept: number;
}

function clampToByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(255, Math.max(0, value));
}

/**
 * 灰階：value*slope+intercept 後依 voiRange 線性對映 0–255（clamp），MONOCHROME1 反轉。
 * 無 voiRange 時以該幀 rescale 後 min/max 對映。彩色（spp>=3）：RGB(A) 原樣複製。
 */
export function applyWindowLevelToPixels(frame: RasterizeFrame): Uint8ClampedArray {
  const { pixels, rows, columns, samplesPerPixel } = frame;
  const pixelCount = Math.max(0, Math.trunc(rows) * Math.trunc(columns));
  const out = new Uint8ClampedArray(pixelCount * 4);

  if (samplesPerPixel >= 3) {
    for (let i = 0; i < pixelCount; i += 1) {
      const src = i * samplesPerPixel;
      const dst = i * 4;
      out[dst] = clampToByte(pixels[src] ?? 0);
      out[dst + 1] = clampToByte(pixels[src + 1] ?? 0);
      out[dst + 2] = clampToByte(pixels[src + 2] ?? 0);
      out[dst + 3] = samplesPerPixel >= 4 ? clampToByte(pixels[src + 3] ?? 255) : 255;
    }
    return out;
  }

  const slope = frame.rescaleSlope ?? 1;
  const intercept = frame.rescaleIntercept ?? 0;
  let lower = frame.voiRange?.lower ?? Number.NaN;
  let upper = frame.voiRange?.upper ?? Number.NaN;

  if (!Number.isFinite(lower) || !Number.isFinite(upper) || upper <= lower) {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < pixelCount; i += 1) {
      const value = (pixels[i * samplesPerPixel] ?? 0) * slope + intercept;
      if (value < min) min = value;
      if (value > max) max = value;
    }
    lower = Number.isFinite(min) ? min : 0;
    upper = Number.isFinite(max) ? max : 0;
  }

  const range = upper - lower;
  for (let i = 0; i < pixelCount; i += 1) {
    const value = (pixels[i * samplesPerPixel] ?? 0) * slope + intercept;
    let mapped = range > 0 ? ((value - lower) / range) * 255 : value <= lower ? 0 : 255;
    mapped = clampToByte(mapped);
    if (frame.photometricMonochrome1) mapped = 255 - mapped;
    const dst = i * 4;
    out[dst] = mapped;
    out[dst + 1] = mapped;
    out[dst + 2] = mapped;
    out[dst + 3] = 255;
  }
  return out;
}

/** 全黑（RGB 皆 0）或全白（RGB 皆 255）視為空白結果；空資料亦視為空白。 */
export function isBlankPngData(rgba: ArrayLike<number>): boolean {
  if (rgba.length === 0) return true;
  let allBlack = true;
  let allWhite = true;
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    if (r !== 0 || g !== 0 || b !== 0) allBlack = false;
    if (r !== 255 || g !== 255 || b !== 255) allWhite = false;
    if (!allBlack && !allWhite) return false;
  }
  return allBlack || allWhite;
}

/**
 * 檔名只含 SOP Instance UID 末 8 碼與幀序，絕不放病人姓名/ID 等敏感欄位。
 * UID 缺失或清理後為空時以 `unknown` 代替。
 */
export function buildSnapFilename(input: {
  sopInstanceUid: string | null;
  frameIndex: number;
  /** 副檔名（預設 `.png`）；只保留小寫英數，自動補上點號。 */
  extension?: string;
}): string {
  const cleaned = (input.sopInstanceUid ?? '').replace(/[^A-Za-z0-9.-]/g, '');
  const tail = cleaned.length > 0 ? cleaned.slice(-8) : 'unknown';
  const frame = Math.max(0, Math.trunc(input.frameIndex)) + 1;
  const extBody = (input.extension ?? '.png').replace(/^\./, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const extension = extBody.length > 0 ? `.${extBody}` : '.png';
  return `dicom-snap-${tail}-frame${frame}${extension}`;
}
