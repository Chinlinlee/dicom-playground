// 瀏覽器端像素編碼（Canvas 2D）：RGBA -> JPEG bytes、上傳圖片 -> JPEG bytes。
// 僅瀏覽器執行；Node 測試不 import 此檔。

export interface EncodedFrame {
  jpeg: Uint8Array;
  rows: number;
  columns: number;
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas 匯出 JPEG 失敗'));
          return;
        }
        void blob
          .arrayBuffer()
          .then((buffer) => resolve(new Uint8Array(buffer)))
          .catch(reject);
      },
      'image/jpeg',
      0.92,
    );
  });
}

export async function pixelsToJpeg(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<EncodedFrame> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('瀏覽器不支援 Canvas 2D');
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return { jpeg: await canvasToJpeg(canvas), rows: height, columns: width };
}

/** 圖形幀：移植舊 JpegGenerator（置中文字＋虛線邊框），改用瀏覽器 Canvas。 */
export async function graphicsFrameToJpeg(
  label: string,
  width: number,
  height: number,
  background: Uint8ClampedArray,
): Promise<EncodedFrame> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('瀏覽器不支援 Canvas 2D');
  context.putImageData(new ImageData(new Uint8ClampedArray(background), width, height), 0, 0);

  context.font = 'bold 50px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#fff';
  context.fillText(label, width / 2, height / 2);

  context.strokeStyle = '#fff';
  context.setLineDash([3, 3]);
  context.strokeRect(0, 0, width, height);

  return { jpeg: await canvasToJpeg(canvas), rows: height, columns: width };
}

/** 上傳圖片（瀏覽器解碼）-> JPEG bytes，保留原始尺寸（取代舊 sharp/filesystem 路徑）。 */
export async function uploadedImageToJpeg(file: File): Promise<EncodedFrame> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('瀏覽器不支援 Canvas 2D');
    context.drawImage(bitmap, 0, 0);
    return { jpeg: await canvasToJpeg(canvas), rows: bitmap.height, columns: bitmap.width };
  } finally {
    bitmap.close();
  }
}
