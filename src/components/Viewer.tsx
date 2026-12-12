import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FilePicker, type FilePickerHandle } from './FilePicker';
import { parseDicomFile } from '../lib/dicom/parse';
import { emitCurrentFileChange } from '../lib/dicom/fileStore';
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
  const [railTarget, setRailTarget] = useState<HTMLElement | null>(null);
  const pickerRef = useRef<FilePickerHandle | null>(null);
  const dragCounterRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    fileRef.current = file;
  }, [file]);
  // 右參數軌 slot 在 layout（Astro）內；掛載後找到並接管，改由本元件 portal 渲染滑桿
  useEffect(() => {
    const el = document.getElementById('tool-rail-slot');
    if (el) {
      el.replaceChildren();
      setRailTarget(el);
    }
  }, []);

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
    emitCurrentFileChange(
      nextFile ? { name: nextFile.name, size: nextFile.size } : null,
    );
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
      // 走 FilePicker.acceptFile 同步目前檔案/儲存/事件；儲存失敗由 FilePicker 提示，不阻擋本頁顯示
      pickerRef.current?.acceptFile(sampleFile);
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

  // 工具操作區拖放：僅 Files 拖曳觸發，計數避免子元素進出造成閃爍（仿 HomeDrop）
  const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files');

  const handleToolDragEnter = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragCounterRef.current += 1;
    setDragActive(true);
  };

  const handleToolDragOver = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
  };

  const handleToolDragLeave = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setDragActive(false);
    }
  };

  const handleToolDrop = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragCounterRef.current = 0;
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) pickerRef.current?.acceptFile(dropped);
  };

  return (
    <div
      className={`flex h-full flex-col gap-4 rounded-lg border-2 border-dashed transition-colors ${
        dragActive ? 'border-lime-400 bg-lime-400/10' : 'border-transparent'
      }`}
      onDragEnter={handleToolDragEnter}
      onDragOver={handleToolDragOver}
      onDragLeave={handleToolDragLeave}
      onDrop={handleToolDrop}
    >
      <FilePicker
        ref={pickerRef}
        variant="toolbar"
        onFileChange={handleFileChange}
        actions={
          <button
            type="button"
            onClick={() => void loadSample()}
            className="rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300"
          >
            載入範例檔案
          </button>
        }
      />

      {/* 影像 viewport：Cornerstone canvas 原樣顯示像素，禁止任何覆蓋層/濾鏡/噪點疊加 */}
      <div
        ref={viewportRef}
        data-testid="viewer-viewport"
        className="h-[420px] w-full overflow-hidden bg-black lg:h-auto lg:min-h-[300px] lg:flex-1"
      />

      {frameCount > 1 && (
        <div className="flex items-center gap-3 rounded-lg border border-zinc-800 px-4 py-3">
          <button
            type="button"
            disabled={frameIndex <= 0}
            onClick={() => goToFrame(frameIndex - 1)}
            className="rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            上一幀
          </button>
          <span className="text-sm text-zinc-200">
            第 {frameIndex + 1} / 共 {frameCount} 幀
          </span>
          <button
            type="button"
            disabled={frameIndex >= frameCount - 1}
            onClick={() => goToFrame(frameIndex + 1)}
            className="rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            下一幀
          </button>
          <p className="text-xs text-zinc-400">也可用滾輪切換幀</p>
        </div>
      )}

      {wl &&
        (railTarget ? (
          createPortal(
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="text-[10px] tracking-[0.18em] text-zinc-500">W 窗寬</span>
              <input
                aria-label="窗寬"
                type="range"
                className="term-range-v h-[118px]"
                min={1}
                max={maxWidth}
                step={1}
                value={Math.round(wl.width)}
                onChange={(event) =>
                  applyWindowLevel({ width: Number(event.target.value), level: wl.level })
                }
              />
              <span className="text-base font-bold tabular-nums text-lime-300">
                {Math.round(wl.width)}
              </span>
              <div className="my-2 w-3/4 border-t border-dashed border-[#2b3d24]" />
              <span className="text-[10px] tracking-[0.18em] text-zinc-500">L 窗位</span>
              <input
                aria-label="窗位"
                type="range"
                className="term-range-v h-[118px]"
                min={-4096}
                max={4096}
                step={1}
                value={Math.round(wl.level)}
                onChange={(event) =>
                  applyWindowLevel({ width: wl.width, level: Number(event.target.value) })
                }
              />
              <span className="text-base font-bold tabular-nums text-lime-300">
                {Math.round(wl.level)}
              </span>
              <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
                影像上拖曳調整
                <br />
                右鍵拖曳縮放 · 滾輪縮放
              </p>
            </div>,
            railTarget,
          )
        ) : (
          <div className="flex flex-wrap items-center gap-6 border border-[#2b3d24] px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-zinc-200">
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
            <label className="flex items-center gap-2 text-sm text-zinc-200">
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
            <p className="text-xs text-zinc-400">也可在影像上拖曳調整、右鍵拖曳縮放、滾輪縮放</p>
          </div>
        ))}
      {railTarget &&
        !wl &&
        createPortal(
          <p className="text-center text-[11px] leading-relaxed text-zinc-500">
            載入影像後
            <br />
            顯示窗寬/窗位
          </p>,
          railTarget,
        )}

      {error && (
        <p role="alert" className="rounded bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
