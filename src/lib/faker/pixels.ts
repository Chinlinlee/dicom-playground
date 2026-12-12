// 程序像素來源（純函數，不依賴 DOM/Canvas，可在 Node unit test 執行）。
// 移植舊 dicom-faker 的兩個程序模式：JpegGenerator 圖形幀與 lorem 隨機圖，
// 改為本機程序產生，不連外抓圖（spec Boundaries）。

export const FRAME_WIDTH = 512;
export const FRAME_HEIGHT = 512;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 漸層＋噪聲的彩色圖（取代舊 lorem 模式的外部圖）。RGBA bytes。 */
export function makeNoisePixels(width: number, height: number, seed: number): Uint8ClampedArray {
  const rand = mulberry32(seed);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const noise = (rand() - 0.5) * 64;
      pixels[i] = Math.max(0, Math.min(255, (x / Math.max(1, width - 1)) * 255 + noise));
      pixels[i + 1] = Math.max(0, Math.min(255, (y / Math.max(1, height - 1)) * 255 + noise));
      pixels[i + 2] = 128 + noise;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

/** 深色背景＋邊框＋隨機形狀（圖形幀的像素層；文字由 encode.ts 的 Canvas 繪製）。 */
export function makeShapePixels(width: number, height: number, seed: number): Uint8ClampedArray {
  const rand = mulberry32(seed);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 24;
    pixels[i + 1] = 24;
    pixels[i + 2] = 32;
    pixels[i + 3] = 255;
  }

  const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = 255;
  };

  // 邊框
  for (let x = 0; x < width; x++) {
    setPixel(x, 0, 255, 255, 255);
    setPixel(x, height - 1, 255, 255, 255);
  }
  for (let y = 0; y < height; y++) {
    setPixel(0, y, 255, 255, 255);
    setPixel(width - 1, y, 255, 255, 255);
  }

  // 隨機矩形與水平線（形狀讓每幀可辨識）
  for (let s = 0; s < 24; s++) {
    const isRect = rand() > 0.5;
    const x0 = Math.floor(rand() * width);
    const y0 = Math.floor(rand() * height);
    const len = 20 + Math.floor(rand() * 120);
    const color = [180 + Math.floor(rand() * 75), 180 + Math.floor(rand() * 75), 180 + Math.floor(rand() * 75)] as const;
    for (let k = 0; k < len; k++) {
      if (isRect) {
        setPixel(x0 + k, y0, color[0], color[1], color[2]);
        setPixel(x0 + k, y0 + 1, color[0], color[1], color[2]);
      } else {
        setPixel(x0, y0 + k, color[0], color[1], color[2]);
      }
    }
  }

  return pixels;
}
