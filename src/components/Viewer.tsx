import { useEffect, useRef, useState } from 'react';
import { FilePicker } from './FilePicker';
import { parseDicomFile } from '../lib/dicom/parse';
import { saveCurrentFile } from '../lib/dicom/fileStore';
import { createViewer, type ViewerHandle } from '../lib/cornerstone/init';
import { trackToolUse } from '../lib/analytics';

interface WindowLevel {
  width: number;
  level: number;
}

export function Viewer() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ViewerHandle | null>(null);
  const fileRef = useRef<File | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wl, setWl] = useState<WindowLevel | null>(null);
  const [maxWidth, setMaxWidth] = useState(4096);
  const [frameCount, setFrameCount] = useState(1);
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    fileRef.current = file;
  }, [file]);

  // 建立一次 viewer（client-only island，Cornerstone 動態載入）
  useEffect(() => {
    let cancelled = false;
    const element = viewportRef.current;
    if (!element) return;

    (async () => {
      try {
        const handle = await createViewer(element);
        if (cancelled) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
        handle.onWindowLevelChange = (next) => {
          setWl(next);
          setMaxWidth(Math.max(256, Math.round(next.width * 4)));
        };
        if (fileRef.current) {
          await loadFileIntoViewer(handle, fileRef.current);
        }
      } catch (cause) {
        console.error('Viewer 初始化失敗', cause);
        if (!cancelled) {
          setError(`Viewer 初始化失敗：${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
    })();

    return () => {
      cancelled = true;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // 僅掛載建立一次
  }, []);

  const loadFileIntoViewer = async (handle: ViewerHandle, nextFile: File) => {
    setError(null);
    let summary;
    try {
      summary = await parseDicomFile(nextFile);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    const ts = summary.transferSyntax;
    if (ts.status !== 'supported') {
      const prefix =
        ts.status === 'conditional' ? '尚未支援（待實測）的 Transfer Syntax' : '不支援的 Transfer Syntax';
      setError(
        `${prefix}「${ts.uid ?? '未知'}」${ts.name}：${ts.reason ?? '不在支援清單'}`,
      );
      setWl(null);
      setFrameCount(1);
      setFrameIndex(0);
      return;
    }
    try {
      await handle.setFile(nextFile);
      trackToolUse('viewer', ts.category);
      setFrameCount(handle.getFrameCount());
      setFrameIndex(0);
    } catch (cause) {
      console.error('影像顯示失敗', cause);
      setError(`影像顯示失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };

  const handleFileChange = (nextFile: File | null) => {
    setFile(nextFile);
    if (nextFile && handleRef.current) {
      void loadFileIntoViewer(handleRef.current, nextFile);
    }
    if (!nextFile) {
      setWl(null);
      setError(null);
      setFrameCount(1);
      setFrameIndex(0);
    }
  };

  const loadSample = async () => {
    try {
      const response = await fetch('/sample.dcm');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      const sampleFile = new File([buffer], 'sample.dcm', { type: 'application/dicom' });
      try {
        await saveCurrentFile(sampleFile);
      } catch {
        // 範例仍在本頁顯示；儲存失敗不阻擋試用
      }
      handleFileChange(sampleFile);
    } catch (cause) {
      setError(`範例影像載入失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };

  const goToFrame = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), frameCount - 1);
    setFrameIndex(clamped);
    void handleRef.current?.setFrameIndex(clamped);
  };

  const applyWindowLevel = (next: WindowLevel) => {
    setWl(next);
    handleRef.current?.setWindowLevel(next.width, next.level);
  };

  return (
    <div className="flex flex-col gap-4">
      <FilePicker onFileChange={handleFileChange} />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void loadSample()}
          className="rounded bg-stone-800 px-4 py-2 text-sm font-bold text-white hover:bg-stone-700"
        >
          載入範例影像
        </button>
        <p className="text-sm text-stone-500">沒有檔案時可先看範例（去識別化 CT）</p>
      </div>

      <div
        ref={viewportRef}
        data-testid="viewer-viewport"
        className="h-[420px] w-full overflow-hidden rounded-lg bg-black"
      />

      {frameCount > 1 && (
        <div className="flex items-center gap-3 rounded-lg border border-stone-200 px-4 py-3">
          <button
            type="button"
            disabled={frameIndex <= 0}
            onClick={() => goToFrame(frameIndex - 1)}
            className="rounded border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100 disabled:opacity-40"
          >
            上一幀
          </button>
          <span className="text-sm text-stone-700">
            第 {frameIndex + 1} / 共 {frameCount} 幀
          </span>
          <button
            type="button"
            disabled={frameIndex >= frameCount - 1}
            onClick={() => goToFrame(frameIndex + 1)}
            className="rounded border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100 disabled:opacity-40"
          >
            下一幀
          </button>
          <p className="text-xs text-stone-500">也可用滾輪切換幀</p>
        </div>
      )}

      {wl && (
        <div className="flex flex-wrap items-center gap-6 rounded-lg border border-stone-200 px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-stone-700">
            窗寬
            <input
              aria-label="窗寬"
              type="range"
              min={1}
              max={maxWidth}
              step={1}
              value={Math.round(wl.width)}
              onChange={(event) =>
                applyWindowLevel({ width: Number(event.target.value), level: wl.level })
              }
            />
            <span className="w-16 tabular-nums">{Math.round(wl.width)}</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-stone-700">
            窗位
            <input
              aria-label="窗位"
              type="range"
              min={-4096}
              max={4096}
              step={1}
              value={Math.round(wl.level)}
              onChange={(event) =>
                applyWindowLevel({ width: wl.width, level: Number(event.target.value) })
              }
            />
            <span className="w-16 tabular-nums">{Math.round(wl.level)}</span>
          </label>
          <p className="text-xs text-stone-500">也可在影像上拖曳調整、右鍵拖曳縮放、滾輪縮放</p>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
