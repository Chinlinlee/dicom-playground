import { useEffect, useRef, useState } from 'react';
import { FilePicker, type FilePickerHandle } from './FilePicker';
import { parseDicomFile } from '../lib/dicom/parse';
import { trackToolUse } from '../lib/analytics';
import { createViewer, type ViewerHandle } from '../lib/cornerstone/init';
import { applyWindowLevelToPixels, buildSnapFilename, isBlankPngData } from '../lib/cornerstone/export';
import {
  clampJpegQuality,
  encodeImage,
  JPEG_QUALITY_DEFAULT,
  JPEG_QUALITY_MAX,
  JPEG_QUALITY_MIN,
  terminateEncodeWorker,
  type ExportFormat,
} from '../lib/snap/encode';
import {
  buildBatchItemName,
  cancelPending,
  createBatchQueue,
  expandFrames,
  formatExtension,
  markDone,
  markError,
  markProcessing,
  type BatchItem,
  type BatchOutputFormat,
  type FrameMode,
} from '../lib/snap/batch';
import { collectFilesFromEntries, dedupeFiles, type FileSystemEntryLike } from '../lib/snap/intake';
import { Zip, ZipPassThrough } from 'fflate';

interface Preview {
  url: string;
  filename: string;
  format: ExportFormat;
}

/** 格式顯示名稱（匯出按鈕與錯誤訊息使用）。 */
function formatLabel(format: ExportFormat): string {
  if (format === 'jpeg') return 'JPEG';
  if (format === 'j2k') return 'J2K';
  return 'PNG';
}

/** 佇列狀態中文顯示文字。 */
function batchStatusText(item: BatchItem): string {
  switch (item.status) {
    case 'processing':
      return '處理中';
    case 'done':
      return '完成';
    case 'error':
      return `錯誤：${item.error ?? '未知錯誤'}`;
    case 'cancelled':
      return '已取消';
    default:
      return '待處理';
  }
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
  // 單檔匯出格式與 JPEG 品質
  const [singleFormat, setSingleFormat] = useState<ExportFormat>('png');
  const [singleQuality, setSingleQuality] = useState(JPEG_QUALITY_DEFAULT);
  // 批次狀態：只存在本元件記憶體，絕不寫入 fileStore / IndexedDB、不發跨頁事件
  const [batchFormat, setBatchFormat] = useState<BatchOutputFormat>('png');
  const [batchQuality, setBatchQuality] = useState(JPEG_QUALITY_DEFAULT);
  const [batchFrameMode, setBatchFrameMode] = useState<FrameMode>('all');
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchFrameCounts, setBatchFrameCounts] = useState<Record<number, number>>({});
  const [batchDownload, setBatchDownload] = useState<{ url: string } | null>(null);
  const batchCancelRef = useRef(false);
  const batchDownloadUrlRef = useRef<string | null>(null);

  /** 清除先前的批次下載連結並 revoke 其 object URL。 */
  const clearBatchDownload = () => {
    if (batchDownloadUrlRef.current) {
      URL.revokeObjectURL(batchDownloadUrlRef.current);
      batchDownloadUrlRef.current = null;
    }
    setBatchDownload(null);
  };

  /** 批次攝入：去重後建立新佇列（只存記憶體，不觸碰共用檔案狀態）。 */
  const intakeBatch = (files: File[]) => {
    clearBatchDownload();
    setBatchFrameCounts({});
    setBatchQueue(createBatchQueue(dedupeFiles(files)));
  };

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
      // 切頁即取消批次並終止編碼 Worker，不做背景續跑
      batchCancelRef.current = true;
      terminateEncodeWorker();
      if (batchDownloadUrlRef.current) {
        URL.revokeObjectURL(batchDownloadUrlRef.current);
        batchDownloadUrlRef.current = null;
      }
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

  const exportImage = async () => {
    const handle = handleRef.current;
    const label = formatLabel(singleFormat);
    if (!handle || !loaded) {
      setError(`尚未載入影像，無法匯出 ${label}`);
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
      const blob = await encodeImage(rgba, frame.columns, frame.rows, {
        format: singleFormat,
        jpegQuality: clampJpegQuality(singleQuality),
      });
      const filename = buildSnapFilename({
        sopInstanceUid: sopInstanceUidRef.current,
        frameIndex: frame.frameIndex,
        extension: formatExtension(singleFormat),
      });
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreview({ url, filename, format: singleFormat });
    } catch (cause) {
      console.error(`${label} 匯出失敗`, cause);
      setError(`${label} 匯出失敗：${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setExporting(false);
    }
  };

  /** 取消批次：設定取消旗標、終止編碼 Worker，並將未處理項目標記已取消。 */
  const cancelBatch = () => {
    batchCancelRef.current = true;
    terminateEncodeWorker();
    setBatchQueue((prev) => cancelPending(prev));
  };

  /**
   * 批次執行：單一 viewer 循序逐檔逐幀以各檔自身 Window tag 轉檔，
   * 串流寫入單一 zip；錯誤隔離至單檔項目，不中斷整批；可取消。
   */
  const runBatch = async () => {
    const handle = handleRef.current;
    if (!handle || batchQueue.length === 0 || batchRunning) return;
    const items = batchQueue;
    batchCancelRef.current = false;
    clearBatchDownload();
    setBatchRunning(true);

    const chunks: Uint8Array[] = [];
    const finished = Promise.withResolvers<void>();
    let zipError: Error | null = null;
    const zip = new Zip((err, chunk, final) => {
      if (err) {
        zipError = err instanceof Error ? err : new Error(String(err));
        finished.resolve();
        return;
      }
      if (chunk) chunks.push(chunk);
      if (final) finished.resolve();
    });

    let sequence = 0;
    let successCount = 0;
    try {
      for (let i = 0; i < items.length; i += 1) {
        if (batchCancelRef.current) break;
        setBatchQueue((prev) => markProcessing(prev, i));
        const nextFile = items[i].file;
        try {
          const summary = await parseDicomFile(nextFile);
          const ts = summary.transferSyntax;
          if (ts.status !== 'supported') {
            const prefix =
              ts.status === 'conditional'
                ? '尚未支援（待實測）的 Transfer Syntax'
                : '不支援的 Transfer Syntax';
            throw new Error(
              `${prefix}「${ts.uid ?? '未知'}」${ts.name}：${ts.reason ?? '不在支援清單'}`,
            );
          }
          await handle.setFile(nextFile);
          const frames = expandFrames(handle.getFrameCount(), batchFrameMode);
          setBatchFrameCounts((prev) => ({ ...prev, [i]: handle.getFrameCount() }));
          if (frames.length === 0) throw new Error('此 DICOM 沒有可匯出的影像幀');
          for (const frameNumber of frames) {
            if (batchCancelRef.current) break;
            await handle.setFrameIndex(frameNumber - 1);
            const frame = await handle.getCurrentFrame();
            // 批次基準：各 DICOM 自身的 Window tag（imageVoiRange），不用單檔手拉值
            const rgba = applyWindowLevelToPixels({ ...frame, voiRange: frame.imageVoiRange });
            if (isBlankPngData(rgba)) {
              throw new Error(
                '匯出結果全黑或全白，可能是窗寬窗位超出影像範圍，不提供此空白結果下載',
              );
            }
            const blob = await encodeImage(rgba, frame.columns, frame.rows, {
              format: batchFormat,
              jpegQuality: clampJpegQuality(batchQuality),
            });
            sequence += 1;
            const name = buildBatchItemName({
              sequence,
              sopInstanceUid: summary.sopInstanceUid,
              frameNumber,
              format: batchFormat,
            });
            const entry = new ZipPassThrough(name);
            zip.add(entry);
            entry.push(new Uint8Array(await blob.arrayBuffer()), true);
            handle.purgeCache();
          }
          if (batchCancelRef.current) break;
          setBatchQueue((prev) => markDone(prev, i));
          successCount += 1;
        } catch (cause) {
          if (batchCancelRef.current) break;
          const message = cause instanceof Error ? cause.message : String(cause);
          setBatchQueue((prev) => markError(prev, i, message));
        }
        // 檔案與檔案之間讓出主執行緒，讓進度與取消按鈕得以回應
        const yielded = Promise.withResolvers<void>();
        setTimeout(yielded.resolve, 0);
        await yielded.promise;
      }

      if (batchCancelRef.current) {
        setBatchQueue((prev) =>
          prev.map((item) =>
            item.status === 'pending' || item.status === 'processing'
              ? { ...item, status: 'cancelled' as const }
              : item,
          ),
        );
        zip.terminate();
        terminateEncodeWorker();
      } else if (successCount > 0) {
        zip.end();
        await finished.promise;
        if (zipError) throw zipError;
        const zipBlob = new Blob(chunks as BlobPart[], { type: 'application/zip' });
        const url = URL.createObjectURL(zipBlob);
        batchDownloadUrlRef.current = url;
        setBatchDownload({ url });
      } else {
        zip.terminate();
      }
    } catch (cause) {
      zip.terminate();
      if (!batchCancelRef.current) {
        setError(`批次匯出失敗：${cause instanceof Error ? cause.message : String(cause)}`);
      }
      if (batchCancelRef.current) terminateEncodeWorker();
    } finally {
      setBatchRunning(false);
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

  const handleToolDrop = async (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragCounterRef.current = 0;
    setDragActive(false);
    // 優先以目錄條目遞迴收集檔案：含目錄或多於一檔時走批次攝入，單檔維持既有單檔流程
    try {
      const entries: FileSystemEntryLike[] = [];
      const items = event.dataTransfer.items;
      for (let i = 0; i < items.length; i += 1) {
        const entry = items[i].webkitGetAsEntry?.();
        if (entry) {
          // 瀏覽器 FileSystemEntry 與最小結構相容，型別上以未知轉型收斂
          const likeEntry = entry as unknown as FileSystemEntryLike;
          entries.push(likeEntry);
        }
      }
      if (entries.length > 0) {
        const hasDirectory = entries.some((entry) => entry.isDirectory);
        const files = await collectFilesFromEntries(entries);
        if (hasDirectory || files.length > 1) {
          intakeBatch(files);
          return;
        }
        if (files.length === 1) {
          pickerRef.current?.acceptFile(files[0]);
          return;
        }
      }
    } catch {
      // 條目收集失敗時退回既有單檔拖放行為
    }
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

      <div className="flex flex-wrap items-center gap-3 border border-term-border px-4 py-3">
        <span className="text-sm font-bold text-zinc-100">單檔匯出格式</span>
        <label className="flex items-center gap-1 text-sm text-zinc-200">
          <input
            type="radio"
            name="snap-single-format"
            data-testid="snap-single-format-png"
            checked={singleFormat === 'png'}
            onChange={() => setSingleFormat('png')}
          />
          PNG
        </label>
        <label className="flex items-center gap-1 text-sm text-zinc-200">
          <input
            type="radio"
            name="snap-single-format"
            data-testid="snap-single-format-jpeg"
            checked={singleFormat === 'jpeg'}
            onChange={() => setSingleFormat('jpeg')}
          />
          JPEG
        </label>
        <label className="flex items-center gap-1 text-sm text-zinc-200">
          <input
            type="radio"
            name="snap-single-format"
            data-testid="snap-single-format-j2k"
            checked={singleFormat === 'j2k'}
            onChange={() => setSingleFormat('j2k')}
          />
          J2K
        </label>
        {singleFormat === 'jpeg' && (
          <label className="flex items-center gap-2 text-sm text-zinc-200">
            JPEG 品質
            <input
              type="range"
              data-testid="snap-single-quality"
              min={JPEG_QUALITY_MIN}
              max={JPEG_QUALITY_MAX}
              value={singleQuality}
              onChange={(event) => setSingleQuality(Number(event.target.value))}
            />
            <span>{singleQuality}</span>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="snap-export"
          disabled={!loaded || exporting}
          onClick={() => void exportImage()}
          className="rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300 disabled:opacity-40"
        >
          {exporting ? '匯出中…' : `匯出 ${formatLabel(singleFormat)}`}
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
          {preview.format === 'j2k' ? (
            <p data-testid="snap-j2k-note" className="text-sm text-zinc-300">
              J2K 為裸 codestream，瀏覽器無法直接預覽，請直接下載圖檔。
            </p>
          ) : (
            <img
              data-testid="snap-preview"
              src={preview.url}
              alt={`匯出的 ${formatLabel(preview.format)} 預覽`}
              className="max-h-[320px] w-auto rounded bg-black object-contain"
            />
          )}
          <a
            data-testid="snap-download"
            href={preview.url}
            download={preview.filename}
            className="w-fit rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300"
          >
            下載 {formatLabel(preview.format)}（{preview.filename}）
          </a>
        </div>
      )}

      <section className="flex flex-col gap-3 border border-term-border px-4 py-3">
        <p className="text-sm font-bold text-zinc-100">批次轉檔</p>
        <p className="text-xs text-zinc-400">
          批次窗寬窗位使用各 DICOM 自身的 Window tag；批次只在本次頁面執行，不影響其他工具頁。
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-zinc-200">
            多檔選取
            <input
              type="file"
              data-testid="snap-batch-files"
              multiple
              disabled={batchRunning}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) intakeBatch(files);
                event.target.value = '';
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-200">
            資料夾選取
            <input
              type="file"
              data-testid="snap-batch-folder"
              disabled={batchRunning}
              ref={(element) => {
                if (element) element.setAttribute('webkitdirectory', '');
              }}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) intakeBatch(files);
                event.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-zinc-200">批次格式</span>
          <label className="flex items-center gap-1 text-sm text-zinc-200">
            <input
              type="radio"
              name="snap-batch-format"
              data-testid="snap-batch-format-png"
              checked={batchFormat === 'png'}
              disabled={batchRunning}
              onChange={() => setBatchFormat('png')}
            />
            PNG
          </label>
          <label className="flex items-center gap-1 text-sm text-zinc-200">
            <input
              type="radio"
              name="snap-batch-format"
              data-testid="snap-batch-format-jpeg"
              checked={batchFormat === 'jpeg'}
              disabled={batchRunning}
              onChange={() => setBatchFormat('jpeg')}
            />
            JPEG
          </label>
          <label className="flex items-center gap-1 text-sm text-zinc-200">
            <input
              type="radio"
              name="snap-batch-format"
              data-testid="snap-batch-format-j2k"
              checked={batchFormat === 'j2k'}
              disabled={batchRunning}
              onChange={() => setBatchFormat('j2k')}
            />
            J2K
          </label>
          {batchFormat === 'jpeg' && (
            <label className="flex items-center gap-2 text-sm text-zinc-200">
              JPEG 品質
              <input
                type="range"
                data-testid="snap-batch-quality"
                min={JPEG_QUALITY_MIN}
                max={JPEG_QUALITY_MAX}
                value={batchQuality}
                disabled={batchRunning}
                onChange={(event) => setBatchQuality(Number(event.target.value))}
              />
              <span>{batchQuality}</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-zinc-200">幀範圍</span>
          <label className="flex items-center gap-1 text-sm text-zinc-200">
            <input
              type="radio"
              name="snap-batch-frames"
              data-testid="snap-batch-frames-all"
              checked={batchFrameMode === 'all'}
              disabled={batchRunning}
              onChange={() => setBatchFrameMode('all')}
            />
            全部幀
          </label>
          <label className="flex items-center gap-1 text-sm text-zinc-200">
            <input
              type="radio"
              name="snap-batch-frames"
              data-testid="snap-batch-frames-first"
              checked={batchFrameMode === 'first'}
              disabled={batchRunning}
              onChange={() => setBatchFrameMode('first')}
            />
            只轉首幀
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="snap-batch-start"
            disabled={batchQueue.length === 0 || batchRunning}
            onClick={() => void runBatch()}
            className="rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300 disabled:opacity-40"
          >
            {batchRunning ? '批次處理中…' : '開始批次轉檔'}
          </button>
          {batchRunning && (
            <button
              type="button"
              data-testid="snap-batch-cancel"
              onClick={cancelBatch}
              className="rounded border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800"
            >
              取消批次
            </button>
          )}
          {batchQueue.length > 0 && (
            <p data-testid="snap-batch-progress" className="text-sm text-zinc-300">
              已完成 {batchQueue.filter((item) => item.status === 'done').length} /{' '}
              {batchQueue.length}
            </p>
          )}
        </div>

        {batchQueue.length > 0 && (
          <ul className="flex flex-col gap-2">
            {batchQueue.map((item, index) => (
              <li
                key={index}
                data-testid={`snap-batch-item-${index}`}
                className="flex flex-wrap items-center gap-3 border border-term-border px-3 py-2 text-sm text-zinc-200"
              >
                <span>{item.file.name}</span>
                <span data-testid={`snap-batch-status-${index}`}>{batchStatusText(item)}</span>
                {batchFrameCounts[index] !== undefined && (
                  <span className="text-xs text-zinc-400">共 {batchFrameCounts[index]} 幀</span>
                )}
              </li>
            ))}
          </ul>
        )}

        {batchDownload && (
          <a
            data-testid="snap-batch-download"
            href={batchDownload.url}
            download="dicom-snap-batch.zip"
            className="w-fit rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300"
          >
            下載批次 ZIP（dicom-snap-batch.zip）
          </a>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
