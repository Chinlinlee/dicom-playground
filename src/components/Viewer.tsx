import { useEffect, useRef, useState } from 'react';
import { FilePicker } from './FilePicker';
import { parseDicomFile } from '../lib/dicom/parse';
import { saveCurrentFile } from '../lib/dicom/fileStore';
import { createViewer, type ViewerHandle } from '../lib/cornerstone/init';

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
      setError(
        `不支援的 Transfer Syntax「${ts.uid ?? '未知'}」${ts.name}：${ts.reason ?? '不在支援清單'}`,
      );
      setWl(null);
      return;
    }
    try {
      await handle.setFile(nextFile);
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
