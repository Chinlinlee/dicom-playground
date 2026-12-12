// ⚠️ 模組頂層不得建立 Worker / OffscreenCanvas / document：SSG 與 Node 測試會 import 本檔。

export type ExportFormat = 'png' | 'jpeg' | 'j2k';

export const J2K_NO_MIME_ERROR = 'J2K codestream 無對應 MIME 類型';

export const JPEG_QUALITY_DEFAULT = 95;
export const JPEG_QUALITY_MIN = 10;
export const JPEG_QUALITY_MAX = 100;

export function clampJpegQuality(quality?: number | null): number {
  if (quality === null || quality === undefined || Number.isNaN(quality)) {
    return JPEG_QUALITY_DEFAULT;
  }
  return Math.min(JPEG_QUALITY_MAX, Math.max(JPEG_QUALITY_MIN, quality));
}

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

export interface EncodeRequest {
  id: number;
  width: number;
  height: number;
  format: ExportFormat;
  jpegQuality: number;
  rgba: ArrayBuffer;
}

export interface EncodeResponse {
  id: number;
  blob?: Blob;
  bytes?: Uint8Array;
  error?: string;
}

let nextRequestId = 1;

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
  const data = new Uint8ClampedArray(rgba.length);
  data.set(rgba);
  if (typeof ImageData !== 'undefined') {
    return new ImageData(data, width, height);
  }
  // 無 ImageData 全域的環境（Node fake canvas）：以同形物件代替，putImageData 的 fake 只讀 .data。
  return { data, width, height, colorSpace: 'srgb' };
}

export async function encodeOnCanvas(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts: EncodeOptions,
  createCanvas: CanvasFactory = defaultCanvasFactory,
): Promise<Blob> {
  const mime = formatToMime(opts.format);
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

export interface EncodeDeps {
  createWorker?: () => Worker;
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
  return new Blob([new Uint8Array(bytes)], { type: '' });
}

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
      if (encodeWorker === null) {
        return encodeOnMainThread(rgba, width, height, opts, deps);
      }
      throw error;
    }
  }
  return encodeOnMainThread(rgba, width, height, opts, deps);
}
