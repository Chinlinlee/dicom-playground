import { useEffect, useRef, useState } from 'react';
import { FilePicker, type FilePickerHandle } from './FilePicker';
import { parseDicomFile } from '../lib/dicom/parse';
import { trackToolUse } from '../lib/analytics';
import { createViewer, type ViewerHandle } from '../lib/cornerstone/init';
import { applyWindowLevelToPixels, buildSnapFilename, isBlankPngData } from '../lib/cornerstone/export';

interface Preview {
  url: string;
  filename: string;
}

export function Snap() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ViewerHandle | null>(null);
  const fileRef = useRef<File | null>(null);
  const sopInstanceUidRef = useRef<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameCount, setFrameCount] = useState(1);
  const [frameIndex, setFrameIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [blankWarning, setBlankWarning] = useState<string | null>(null);
  const pickerRef = useRef<FilePickerHandle | null>(null);
  const dragCounterRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    fileRef.current = file;
  }, [file]);

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
    setBlankWarning(null);
  };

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
        // 窗寬窗位在影像上拖曳改變時，舊預覽已過時，清掉避免誤下載
        handle.onWindowLevelChange = () => {
          clearPreview();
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
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
    // 僅掛載建立一次
  }, []);

  const loadFileIntoViewer = async (handle: ViewerHandle, nextFile: File) => {
    setError(null);
    clearPreview();
    setLoaded(false);
    sopInstanceUidRef.current = null;
    let summary;
    try {
      summary = await parseDicomFile(nextFile);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    sopInstanceUidRef.current = summary.sopInstanceUid;
    const ts = summary.transferSyntax;
    if (ts.status !== 'supported') {
      const prefix =
        ts.status === 'conditional' ? '尚未支援（待實測）的 Transfer Syntax' : '不支援的 Transfer Syntax';
      setError(
        `${prefix}「${ts.uid ?? '未知'}」${ts.name}：${ts.reason ?? '不在支援清單'}`,
      );
      setFrameCount(1);
      setFrameIndex(0);
      return;
    }
    try {
      await handle.setFile(nextFile);
      trackToolUse('snap', ts.category);
      setFrameCount(handle.getFrameCount());
      setFrameIndex(0);
      setLoaded(true);
    } catch (cause) {
      console.error('影像顯示失敗', cause);
      setError(`影像顯示失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };

  const handleFileChange = (nextFile: File | null) => {
    setFile(nextFile);
    clearPreview();
    setLoaded(false);
    sopInstanceUidRef.current = null;
    if (nextFile && handleRef.current) {
      void loadFileIntoViewer(handleRef.current, nextFile);
    }
    if (!nextFile) {
      setError(null);
      setFrameCount(1);
      setFrameIndex(0);
    }
  };

  const goToFrame = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), frameCount - 1);
    setFrameIndex(clamped);
    clearPreview();
    void handleRef.current?.setFrameIndex(clamped);
  };

  const exportPng = async () => {
    const handle = handleRef.current;
    if (!handle || !loaded) {
      setError('尚未載入影像，無法匯出 PNG');
      return;
    }
    setExporting(true);
    setError(null);
    clearPreview();
    try {
      const frame = await handle.getCurrentFrame();
      const rgba = applyWindowLevelToPixels(frame);
      if (isBlankPngData(rgba)) {
        setBlankWarning(
          '匯出結果全黑或全白，可能是窗寬窗位超出影像範圍。請調整窗寬窗位後再匯出，不提供此空白結果下載。',
        );
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = frame.columns;
      canvas.height = frame.rows;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('無法建立畫布以匯出 PNG');
      context.putImageData(new ImageData(new Uint8ClampedArray(rgba), frame.columns, frame.rows), 0, 0);
      const blobPromise = Promise.withResolvers<Blob | null>();
      canvas.toBlob(blobPromise.resolve, 'image/png');
      const blob = await blobPromise.promise;
      if (!blob) throw new Error('PNG 轉檔失敗：瀏覽器未產生圖檔');
      const filename = buildSnapFilename({
        sopInstanceUid: sopInstanceUidRef.current,
        frameIndex: frame.frameIndex,
      });
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreview({ url, filename });
    } catch (cause) {
      console.error('PNG 匯出失敗', cause);
      setError(`PNG 匯出失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setExporting(false);
    }
  };

  // 工具操作區拖放：僅 Files 拖曳觸發，計數避免子元素進出造成閃爍（仿 Viewer，不攔截 viewport 的 pointer 操作）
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
      className={`flex flex-col gap-4 rounded-lg border-2 border-dashed transition-colors ${
        dragActive ? 'border-lime-400 bg-lime-400/10' : 'border-transparent'
      }`}
      onDragEnter={handleToolDragEnter}
      onDragOver={handleToolDragOver}
      onDragLeave={handleToolDragLeave}
      onDrop={handleToolDrop}
    >
      <FilePicker ref={pickerRef} variant="toolbar" onFileChange={handleFileChange} />

      <div
        ref={viewportRef}
        data-testid="snap-viewport"
        className="h-[420px] w-full overflow-hidden bg-black"
      />

      {frameCount > 1 && (
        <div className="flex items-center gap-3 border border-term-border px-4 py-3">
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

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="snap-export"
          disabled={!loaded || exporting}
          onClick={() => void exportPng()}
          className="rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300 disabled:opacity-40"
        >
          {exporting ? '匯出中…' : '匯出 PNG'}
        </button>
        <p className="text-sm text-zinc-400">匯出會套用目前幀與窗寬窗位，先預覽確認再下載</p>
      </div>

      {blankWarning && (
        <p
          role="alert"
          data-testid="snap-blank-warning"
          className="border border-term-border bg-black/40 px-4 py-3 text-sm text-zinc-200"
        >
          {blankWarning}
        </p>
      )}

      {preview && (
        <div className="flex flex-col gap-3 border border-term-border px-4 py-3">
          <p className="text-sm font-bold text-zinc-100">匯出預覽</p>
          <img
            data-testid="snap-preview"
            src={preview.url}
            alt="匯出的 PNG 預覽"
            className="max-h-[320px] w-auto rounded bg-black object-contain"
          />
          <a
            data-testid="snap-download"
            href={preview.url}
            download={preview.filename}
            className="w-fit rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300"
          >
            下載 PNG（{preview.filename}）
          </a>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
