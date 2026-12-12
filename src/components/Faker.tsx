import { useEffect, useRef, useState } from 'react';
import {
  buildFakerZip,
  generateFakerInstances,
  type FakerStructure,
  type FrameProvider,
} from '../lib/faker/generate';
import {
  graphicsFrameToJpeg,
  pixelsToJpeg,
  uploadedImageToJpeg,
  type EncodedFrame,
} from '../lib/faker/encode';
import { FRAME_HEIGHT, FRAME_WIDTH, makeNoisePixels, makeShapePixels } from '../lib/faker/pixels';
import { trackToolUse } from '../lib/analytics';

type PixelSource = 'graphics' | 'noise' | 'upload';

interface UploadItem {
  id: string;
  file: File;
  url: string;
}

const COUNT_FIELDS = [
  { key: 'patients', label: '病患數' },
  { key: 'studiesPerPatient', label: '每位病患檢查數' },
  { key: 'seriesPerStudy', label: '每檢查系列數' },
  { key: 'imagesPerSeries', label: '每系列影像數' },
  { key: 'framesPerImage', label: '每影像幀數' },
] as const;

type CountKey = (typeof COUNT_FIELDS)[number]['key'];

export function Faker() {
  const [counts, setCounts] = useState<Record<CountKey, number>>({
    patients: 1,
    studiesPerPatient: 1,
    seriesPerStudy: 1,
    imagesPerSeries: 1,
    framesPerImage: 1,
  });
  const [source, setSource] = useState<PixelSource>('graphics');
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ count: number; url: string } | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const uploadsRef = useRef<UploadItem[]>([]);

  useEffect(() => {
    uploadsRef.current = uploads;
  }, [uploads]);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      for (const item of uploadsRef.current) URL.revokeObjectURL(item.url);
    };
    // 僅卸載時釋放 object URL
  }, []);

  const setCount = (key: CountKey, value: number) => {
    setCounts((prev) => ({ ...prev, [key]: Math.max(1, Math.min(20, value || 1)) }));
  };

  const addUploads = (files: FileList | null) => {
    if (!files) return;
    const items = [...files].map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      file,
      url: URL.createObjectURL(file),
    }));
    setUploads((prev) => [...prev, ...items]);
  };

  const moveUpload = (index: number, direction: -1 | 1) => {
    setUploads((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeUpload = (index: number) => {
    setUploads((prev) => {
      const removed = prev[index];
      if (removed) URL.revokeObjectURL(removed.url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      let structure: FakerStructure;
      let provider: FrameProvider;

      if (source === 'upload') {
        if (uploads.length === 0) {
          throw new Error('尚未上傳任何圖片，請先選取圖片（每張圖產生一個 Instance）');
        }
        structure = {
          patients: 1,
          studiesPerPatient: 1,
          seriesPerStudy: 1,
          imagesPerSeries: uploads.length,
          framesPerImage: 1,
        };
        const cache = new Map<number, EncodedFrame>();
        provider = async ({ imageIndex }) => {
          const cached = cache.get(imageIndex);
          if (cached) return cached;
          const file = uploads[imageIndex].file;
          const encoded = await uploadedImageToJpeg(file);
          cache.set(imageIndex, encoded);
          return encoded;
        };
      } else if (source === 'graphics') {
        structure = { ...counts };
        const seedBase = Math.floor(Math.random() * 1_000_000);
        provider = async ({ frameIndex }) =>
          graphicsFrameToJpeg(
            String(frameIndex),
            FRAME_WIDTH,
            FRAME_HEIGHT,
            makeShapePixels(FRAME_WIDTH, FRAME_HEIGHT, seedBase + frameIndex),
          );
      } else {
        structure = { ...counts };
        const seedBase = Math.floor(Math.random() * 1_000_000);
        provider = async ({ patientIndex, studyIndex, seriesIndex, imageIndex, frameIndex }) =>
          pixelsToJpeg(
            makeNoisePixels(
              FRAME_WIDTH,
              FRAME_HEIGHT,
              seedBase + patientIndex * 10000 + studyIndex * 1000 + seriesIndex * 100 + imageIndex * 10 + frameIndex,
            ),
            FRAME_WIDTH,
            FRAME_HEIGHT,
          );
      }

      const instances = await generateFakerInstances(structure, provider);
      trackToolUse('faker', 'jpeg');
      const zip = buildFakerZip(instances);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
      resultUrlRef.current = url;
      setResult({ count: instances.length, url });
    } catch (cause) {
      setError(`產生失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="border border-term-border bg-black/40 px-3 py-2 text-sm text-zinc-200">
        產出檔案標示為模擬資料（假 PatientID / FAKE 命名），僅供開發與測試，不得用於臨床。
      </p>

      <fieldset disabled={source === 'upload'}>
        <legend className="font-bold text-zinc-100">數量（程式模式）</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {COUNT_FIELDS.map(({ key, label }) => (
            <label key={key} className="flex flex-col gap-1 text-sm text-zinc-200">
              {label}
              <input
                aria-label={label}
                type="number"
                min={1}
                max={20}
                value={counts[key]}
                onChange={(event) => setCount(key, Number(event.target.value))}
                className="w-24 rounded border border-term-border px-2 py-1"
              />
            </label>
          ))}
        </div>
        {source === 'upload' && (
          <p className="mt-1 text-xs text-zinc-400">上傳模式固定 1 位病患 / 1 檢查 / 1 系列，每張圖一個 Instance。</p>
        )}
      </fieldset>

      <fieldset>
        <legend className="font-bold text-zinc-100">像素來源</legend>
        <div className="mt-2 flex flex-wrap gap-5 text-sm text-zinc-200">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="pixel-source"
              value="graphics"
              checked={source === 'graphics'}
              onChange={() => setSource('graphics')}
            />
            程序圖形幀（文字＋邊框）
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="pixel-source"
              value="noise"
              checked={source === 'noise'}
              onChange={() => setSource('noise')}
            />
            程序隨機彩色圖
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="pixel-source"
              value="upload"
              checked={source === 'upload'}
              onChange={() => setSource('upload')}
            />
            上傳圖片序列（一圖一 Instance）
          </label>
        </div>
      </fieldset>

      {source === 'upload' && (
        <div>
          <label className="cursor-pointer rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300">
            上傳圖片
            <input
              aria-label="上傳圖片"
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(event) => addUploads(event.target.files)}
            />
          </label>
          {uploads.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-3">
              {uploads.map((item, index) => (
                <li key={item.id} className="border border-term-border p-2 text-center">
                  <img src={item.url} alt={item.file.name} className="h-20 w-20 object-cover" />
                  <p className="mt-1 max-w-24 truncate text-xs text-zinc-300">{item.file.name}</p>
                  <div className="mt-1 flex justify-center gap-1 text-xs">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveUpload(index, -1)}
                      className="rounded border border-term-border px-2 py-0.5 disabled:opacity-40"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={index === uploads.length - 1}
                      onClick={() => moveUpload(index, 1)}
                      className="rounded border border-term-border px-2 py-0.5 disabled:opacity-40"
                    >
                      →
                    </button>
                    <button
                      type="button"
                      onClick={() => removeUpload(index)}
                      className="rounded border border-red-900 px-2 py-0.5 text-red-300"
                    >
                      移除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void generate()}
          className="rounded bg-lime-400 px-5 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300 disabled:opacity-50"
        >
          {busy ? '產生中…' : '產生假 DICOM（zip）'}
        </button>
        {result && (
          <a
            href={result.url}
            download="faker-dicom.zip"
            className="rounded bg-lime-400 px-5 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300"
          >
            下載 zip（{result.count} 個 DICOM）
          </a>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
