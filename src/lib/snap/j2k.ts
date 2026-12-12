// J2K codestream 無損編碼器（RGBA -> .j2k bytes）：以 @cornerstonejs/codec-openjpeg 的
// Emscripten wasm2js 單檔建置（dist/openjpegjs.js，含 encoder）動態載入，
// 只有第一次真正編碼 J2K 時才下載／解析 ~747KB 產物，PNG/JPEG 路徑完全不碰。
// 授權歸屬：CornerstoneJS codec-openjpeg（MIT）；底層 OpenJPEG 2.5.4（BSD-2-Clause）。

/** codec-openjpeg J2KEncoder 的最小型別（套件未附型別宣告）。 */
interface J2KEncoderLike {
  getDecodedBuffer: (info: {
    width: number;
    height: number;
    bitsPerSample: number;
    componentCount: number;
    isSigned: boolean;
  }) => Uint8Array;
  setQuality: (lossless: boolean) => void;
  setDecompositions: (levels: number) => void;
  encode: () => void;
  getEncodedBuffer: (offset: number) => Uint8Array;
}

interface OpenJpegModuleLike {
  J2KEncoder: new () => J2KEncoderLike;
}

/** decomposition 層級上限：超過此值對一般照片無意義，且小圖會直接被 OpenJPEG 拒絕。 */
const MAX_DECOMPOSITIONS = 5;

/**
 * decomposition 層級 clamp：levels = clamp(floor(log2(min(w, h))), 0, 5)。
 * 預設 5 層在小圖（如 1x1、16x16）會觸發 OpenJPEG「resolutions too high」錯誤，
 * 故依最短邊推導；最短邊 < 2 時 log2 為負，clamp 到 0。
 */
export function j2kDecompositions(width: number, height: number): number {
  const levels = Math.floor(Math.log2(Math.min(width, height)));
  return Math.min(MAX_DECOMPOSITIONS, Math.max(0, levels));
}

// 編碼器模組的單例 promise：多人同時首次編碼也只載入一次；載入失敗時清快取以便重試。
let encoderModulePromise: Promise<OpenJpegModuleLike> | null = null;

async function loadEncoderModule(): Promise<OpenJpegModuleLike> {
  if (!encoderModulePromise) {
    encoderModulePromise = (async (): Promise<OpenJpegModuleLike> => {
      // 動態 import 為必要：747KB wasm2js 產物只能在第一次 J2K 編碼時才載入，
      // 靜態 import 會把編碼器拉進主 chunk、PNG/JPEG 使用者也得下載。
      // wasm2js 單檔是 Emscripten MODULARIZE 工廠：CJS／Node 下 default 即工廠函式，
      // Vite 打包後同樣以 default 匯出；直接呼叫並 await（工廠回傳的 Module 可 await）。
      const raw: unknown = await import('@cornerstonejs/codec-openjpeg');
      let candidate: unknown = raw;
      if (raw !== null && typeof raw === 'object' && 'default' in raw) {
        candidate = raw.default ?? raw;
      } else if (typeof raw === 'function' && 'default' in raw) {
        candidate = (raw as { default?: unknown }).default ?? raw;
      }
      const mod: unknown =
        typeof candidate === 'function'
          ? await (candidate as () => Promise<unknown> | unknown)()
          : candidate;
      if (mod === null || typeof mod !== 'object' || !('J2KEncoder' in mod)) {
        throw new Error('codec-openjpeg 未提供 J2KEncoder');
      }
      const ctor: unknown = mod.J2KEncoder;
      if (typeof ctor !== 'function') {
        throw new Error('codec-openjpeg 未提供 J2KEncoder');
      }
      return mod as OpenJpegModuleLike;
    })();
    // 載入失敗（例如網路錯誤）時不快取失敗的 promise，下一次呼叫可重新載入。
    encoderModulePromise.catch(() => {
      encoderModulePromise = null;
    });
  }
  return encoderModulePromise;
}

/**
 * RGBA -> J2K codestream bytes（無損 5/3 可逆）。
 * 4-component RGBA 原樣餵入（componentCount=4，依序 R/G/B/A）；
 * setQuality(true) 即 lossless 模式（與套件預設相同，明確寫出避免日後預設變更）。
 * 回傳的 Uint8Array 是獨立複本，不會隨 WASM heap 回收而失效。
 */
export async function encodeJ2kLossless(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Uint8Array> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`J2K 编碼尺寸無效：${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(
      `J2K 编碼資料長度不符：需要 ${width * height * 4} bytes（RGBA），實際 ${rgba.length} bytes`,
    );
  }

  let mod: OpenJpegModuleLike;
  try {
    mod = await loadEncoderModule();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`J2K 编碼器載入失敗：${detail}`);
  }

  try {
    const encoder = new mod.J2KEncoder();
    const decoded = encoder.getDecodedBuffer({
      width,
      height,
      bitsPerSample: 8,
      componentCount: 4,
      isSigned: false,
    });
    decoded.set(rgba);
    encoder.setQuality(true);
    encoder.setDecompositions(j2kDecompositions(width, height));
    encoder.encode();
    // getEncodedBuffer 回傳 WASM heap 視圖，複製成獨立 Uint8Array 才安全持有。
    const encoded = encoder.getEncodedBuffer(0);
    const bytes = new Uint8Array(encoded.byteLength);
    bytes.set(encoded);
    if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0x4f) {
      throw new Error('J2K 编碼結果格式異常（缺少 SOI 標記）');
    }
    return bytes;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('J2K')) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`J2K 编碼失敗（${width}x${height}）：${detail}`);
  }
}
