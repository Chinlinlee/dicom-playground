// Snap 影像編碼：RGBA -> PNG/JPEG/J2K Blob。
// 優先在 lazily 建立的單例 Web Worker（OffscreenCanvas）編碼，主執行緒不卡頓；
// Worker / OffscreenCanvas 不可用（Node 測試、舊瀏覽器）時退回主執行緒：
// PNG/JPEG 走 canvas.toBlob，J2K 走 j2k.ts 動態載入 codec-openjpeg 編碼器（主執行緒 lazy）。
// ⚠️ 模組頂層不得建立 Worker / OffscreenCanvas / document：SSG 與 Node 測試會 import 本檔。

export type ExportFormat = 'png' | 'jpeg' | 'j2k';

/** J2K codestream 無對應 MIME 類型（formatToMime 的錯誤訊息，非 pending）。 */
export const J2K_NO_MIME_ERROR = 'J2K codestream 無對應 MIME 類型';

export const JPEG_QUALITY_DEFAULT = 95;
export const JPEG_QUALITY_MIN = 10;
export const JPEG_QUALITY_MAX = 100;

/** JPEG 品質：未給 / null / NaN -> 95，其餘 clamp 到 10–100。 */
export function clampJpegQuality(quality?: number | null): number {
  if (quality === null || quality === undefined || Number.isNaN(quality)) {
    return JPEG_QUALITY_DEFAULT;
  }
  return Math.min(JPEG_QUALITY_MAX, Math.max(JPEG_QUALITY_MIN, quality));
}

/** 格式 -> MIME；J2K 是裸 codestream（非 JP2），無對應 MIME，呼叫即拋錯（編碼路徑不經此函式）。 */
export function formatToMime(format: ExportFormat): 'image/png' | 'image/jpeg' {
  switch (format) {
    case 'png':
      return 'image/png';
    case 'jpeg':
      return 'image/jpeg';
    case 'j2k':
      throw new Error(J2K_NO_MIME_ERROR);
  }
}

export interface EncodeOptions {
  format: ExportFormat;
  jpegQuality?: number | null;
}

/** 傳給 encode.worker.ts 的訊息；rgba 為可 transfer 的 ArrayBuffer（呼叫端已複製）。 */
export interface EncodeRequest {
  id: number;
  width: number;
  height: number;
  format: ExportFormat;
  /** 已 clamp 的品質（10–100）。 */
  jpegQuality: number;
  rgba: ArrayBuffer;
}

/** Worker 回覆：成功帶 blob（PNG/JPEG）或 bytes（J2K codestream）；失敗帶 error 字串。 */
export interface EncodeResponse {
  id: number;
  blob?: Blob;
  bytes?: Uint8Array;
  error?: string;
}

let nextRequestId = 1;

/**
 * 組裝 Worker 訊息（純函式，可單測）。
 * RGBA 一律複製成新的 Uint8Array buffer：消除原呼叫端 byteOffset / 型別差異，
 * 且該 buffer 可獨占 transfer 給 Worker（不與主執行緒共用）。
 * 未給 id 時用模組遞增序號，給了就用給定值。
 */
export function buildEncodeRequest(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions,
  id?: number,
): EncodeRequest {
  const copy = new Uint8Array(rgba.length);
  copy.set(rgba);
  return {
    id: id ?? nextRequestId++,
    width,
    height,
    format: opts.format,
    jpegQuality: clampJpegQuality(opts.jpegQuality),
    rgba: copy.buffer,
  };
}

// ---- 主執行緒 canvas 回退（可注入 fake canvas 供測試） ----

/** 回退編碼需要的最小 canvas 介面（真實 HTMLCanvasElement 與測試 fake 都符合）。 */
export interface CanvasLike {
  width: number;
  height: number;
  getContext: (contextId: '2d') => CanvasContextLike | null;
  toBlob: (
    callback: (blob: Blob | null) => void,
    type?: string,
    quality?: number,
  ) => void;
}

export interface ImageDataLike {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  colorSpace: PredefinedColorSpace;
}

export interface CanvasContextLike {
  putImageData: (data: ImageDataLike, dx: number, dy: number) => void;
}

export type CanvasFactory = (width: number, height: number) => CanvasLike;

function defaultCanvasFactory(width: number, height: number): CanvasLike {
  if (typeof document === 'undefined') {
    throw new Error('目前環境不支援 Canvas，無法在主執行緒編碼');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toImageData(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): ImageDataLike {
  // 複製成獨立 ArrayBuffer 的 Uint8ClampedArray，滿足 ImageData 型別並避免外部修改影響。
  const data = new Uint8ClampedArray(rgba.length);
  data.set(rgba);
  if (typeof ImageData !== 'undefined') {
    return new ImageData(data, width, height);
  }
  // 無 ImageData 全域的環境（Node fake canvas）：以同形物件代替，putImageData 的 fake 只讀 .data。
  return { data, width, height, colorSpace: 'srgb' };
}

/**
 * 主執行緒 canvas 編碼（回退路徑本體，也可直接注入使用）。
 * J2K 無 canvas 編碼器，一律經 formatToMime 拋出無 MIME 錯誤；J2K 回退走 j2k.ts。
 */
export async function encodeOnCanvas(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions,
  createCanvas: CanvasFactory = defaultCanvasFactory,
): Promise<Blob> {
  const mime = formatToMime(opts.format); // j2k 在此拋錯
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('瀏覽器不支援 Canvas 2D');
  context.putImageData(toImageData(rgba, width, height), 0, 0);

  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  const done = (blob: Blob | null): void => {
    if (blob) resolve(blob);
    else reject(new Error(`Canvas 編碼失敗（${mime}）`));
  };
  if (opts.format === 'jpeg') {
    canvas.toBlob(done, mime, clampJpegQuality(opts.jpegQuality) / 100);
  } else {
    canvas.toBlob(done, mime);
  }
  return promise;
}

// ---- Worker 單例 ----

export interface EncodeDeps {
  /** 注入用（測試）：自備 Worker 工廠；不給則用瀏覽器預設 Worker。 */
  createWorker?: () => Worker;
  /** 注入用（測試）：自備 canvas 工廠，僅回退路徑使用。 */
  createCanvas?: CanvasFactory;
}

let encodeWorker: Worker | null = null;
const pending = new Map<number, { resolve: (blob: Blob) => void; reject: (err: Error) => void }>();

function isWorkerAvailable(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
}

function getOrCreateWorker(factory?: () => Worker): Worker {
  if (encodeWorker) return encodeWorker;
  const worker = factory
    ? factory()
    : new Worker(new URL('../../workers/encode.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<EncodeResponse>) => {
    const { id, blob, bytes, error } = event.data;
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (error) entry.reject(new Error(error));
    else if (blob) entry.resolve(blob);
    // J2K：Worker 回 codestream bytes，這裡包裝成 Blob（type 留空，不冒充標準 MIME）。
    else if (bytes) entry.resolve(new Blob([new Uint8Array(bytes)], { type: '' }));
    else entry.reject(new Error('Encode worker 未回傳編碼結果'));
  };
  worker.onerror = (event: ErrorEvent) => {
    const message = event.message || 'Encode worker 發生錯誤';
    for (const entry of pending.values()) entry.reject(new Error(message));
    pending.clear();
  };
  encodeWorker = worker;
  return worker;
}

/** 終止單例 Worker 並 reject 進行中的請求；下一次 encodeImage 會重新建立。 */
export function terminateEncodeWorker(): void {
  if (!encodeWorker) return;
  const worker = encodeWorker;
  encodeWorker = null;
  for (const entry of pending.values()) {
    entry.reject(new Error('Encode worker 已終止'));
  }
  pending.clear();
  worker.terminate();
}

function encodeViaWorker(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions,
  workerFactory?: () => Worker,
): Promise<Blob> {
  const request = buildEncodeRequest(rgba, width, height, opts);
  const worker = getOrCreateWorker(workerFactory);
  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  pending.set(request.id, { resolve, reject });
  try {
    // transfer 的是 request.rgba 本身（buildEncodeRequest 已複製），主執行緒不再持有。
    worker.postMessage(request, [request.rgba]);
  } catch (error) {
    pending.delete(request.id);
    reject(error instanceof Error ? error : new Error(String(error)));
  }
  return promise;
}

/** 主執行緒 J2K 回退：動態 import j2k.ts（lazy，靜態 import 會把 ~747KB 編碼器拉進主 chunk）。 */
async function encodeJ2kOnMainThread(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Promise<Blob> {
  const { encodeJ2kLossless } = await import('./j2k');
  const bytes = await encodeJ2kLossless(rgba, width, height);
  // 複製成 ArrayBuffer-backed 視圖以符合 BlobPart 型別。
  return new Blob([new Uint8Array(bytes)], { type: '' });
}

/** 主執行緒回退分派：PNG/JPEG 走 canvas，J2K 走 j2k.ts。 */
function encodeOnMainThread(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions,
  deps: EncodeDeps,
): Promise<Blob> {
  return opts.format === 'j2k'
    ? encodeJ2kOnMainThread(rgba, width, height)
    : encodeOnCanvas(rgba, width, height, opts, deps.createCanvas);
}

/**
 * RGBA -> PNG/JPEG/J2K Blob。
 * Worker 可用時在 Worker 編碼；建立失敗或不支援時退回主執行緒
 * （PNG/JPEG 用 canvas、J2K 動態載入 j2k.ts，仍是 lazy）。
 */
export async function encodeImage(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions = { format: 'png' },
  deps: EncodeDeps = {},
): Promise<Blob> {
  const workerUsable = deps.createWorker !== undefined || isWorkerAvailable();
  if (workerUsable) {
    try {
      return await encodeViaWorker(rgba, width, height, opts, deps.createWorker);
    } catch (error) {
      // Worker 建立本身失敗（例如建構子拋錯）才退回主執行緒；
      // 已建立後回傳的錯誤（如 J2K 編碼失敗）原樣拋出，避免重複編碼掩蓋錯誤。
      // 判別：encodeWorker 尚不存在代表還沒成功建立過。
      if (encodeWorker === null) {
        return encodeOnMainThread(rgba, width, height, opts, deps);
      }
      throw error;
    }
  }
  return encodeOnMainThread(rgba, width, height, opts, deps);
}
