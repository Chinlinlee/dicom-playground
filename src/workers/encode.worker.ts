type ExportFormat = 'png' | 'jpeg' | 'j2k';

interface EncodeRequest {
  id: number;
  width: number;
  height: number;
  format: ExportFormat;
  jpegQuality: number;
  rgba: ArrayBuffer;
}

interface EncodeResponse {
  id: number;
  blob?: Blob;
  bytes?: Uint8Array;
  error?: string;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null;
  postMessage: (message: EncodeResponse, transfer?: Transferable[]) => void;
};

function clampJpegQuality(quality?: number | null): number {
  if (quality === null || quality === undefined || Number.isNaN(quality)) return 95;
  return Math.min(100, Math.max(10, quality));
}

workerScope.onmessage = (event: MessageEvent<EncodeRequest>) => {
  const { id, width, height, format, jpegQuality, rgba } = event.data;
  const replyError = (message: string): void => workerScope.postMessage({ id, error: message });

  if (format === 'j2k') {
    // 動態 import 為必要：編碼器（~747KB wasm2js）只在第一次 J2K 編碼時載入，
    // 靜態 import 會讓每個 PNG/JPEG 使用者也下載它。
    void (async () => {
      try {
        const { encodeJ2kLossless } = await import('../lib/snap/j2k');
        const bytes = await encodeJ2kLossless(new Uint8Array(rgba), width, height);
        workerScope.postMessage({ id, bytes }, [bytes.buffer]);
      } catch (error) {
        replyError(error instanceof Error ? error.message : String(error));
      }
    })();
    return;
  }

  void (async () => {
    try {
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) {
        replyError('瀏覽器不支援 OffscreenCanvas 2D');
        return;
      }
      const data = new Uint8ClampedArray(rgba);
      context.putImageData(new ImageData(data, width, height), 0, 0);
      const blob =
        format === 'jpeg'
          ? await canvas.convertToBlob({ type: mime, quality: clampJpegQuality(jpegQuality) / 100 })
          : await canvas.convertToBlob({ type: mime });
      workerScope.postMessage({ id, blob });
    } catch (error) {
      replyError(error instanceof Error ? error.message : String(error));
    }
  })();
};
