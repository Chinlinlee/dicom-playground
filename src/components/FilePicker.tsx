import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  clearCurrentFile,
  emitCurrentFileChange,
  FileStoreError,
  loadCurrentFile,
  saveCurrentFile,
} from '../lib/dicom/fileStore';

interface CurrentFileInfo {
  name: string;
  size: number;
}

function formatBytes(size: number): string {
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export interface FilePickerHandle {
  acceptFile: (file: File) => void;
}

interface Props {
  onFileChange: (file: File | null) => void;
  variant?: 'box' | 'toolbar';
  actions?: ReactNode;
  ref?: Ref<FilePickerHandle>;
}

export function FilePicker({ onFileChange, variant = 'box', actions, ref }: Props) {
  const [current, setCurrent] = useState<CurrentFileInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await loadCurrentFile();
        if (!cancelled && stored) {
          const file = new File([stored.blob], stored.name, { type: stored.blob.type });
        setCurrent({ name: file.name, size: file.size });
        emitCurrentFileChange({ name: file.name, size: file.size });
        onFileChange(file);
      }
      } catch (cause) {
        if (!cancelled) {
          const reason = cause instanceof FileStoreError ? cause.message : String(cause);
          setError(`${reason}。請在本頁重新選取檔案。`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // 只在掛載時讀取一次沿用檔案；之後的變更由本元件操作觸發
  }, []);

  const acceptFile = async (file: File) => {
    setCurrent({ name: file.name, size: file.size });
    emitCurrentFileChange({ name: file.name, size: file.size });
    onFileChange(file);
    try {
      await saveCurrentFile(file);
      setError(null);
    } catch {
      // 本頁已套用檔案；儲存失敗只影響跨頁沿用，明確告知需重新選取
      setError('瀏覽器儲存空間不足或無法使用，本檔案只套用於本頁；切換到其他工具頁時需重新選取。');
    }
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void acceptFile(file);
  };

  const handleClear = async () => {
    try {
      await clearCurrentFile();
    } catch {
      // 清除失敗不擋本頁操作，但狀態需如實反映
      setError('清除儲存檔案失敗，請重試。');
      return;
    }
    setCurrent(null);
    setError(null);
    emitCurrentFileChange(null);
    if (inputRef.current) inputRef.current.value = '';
    onFileChange(null);
  };

  useImperativeHandle(ref, () => ({
    acceptFile: (file: File) => {
      void acceptFile(file);
    },
  }));

  const pickButton = (
    <label className="cursor-pointer rounded bg-lime-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-lime-300">
      選取檔案
      <input
        ref={inputRef}
        type="file"
        accept=".dcm,application/dicom"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void acceptFile(file);
        }}
      />
    </label>
  );
  const clearButton = current ? (
    <button
      type="button"
      onClick={() => void handleClear()}
      className="rounded border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800"
    >
      清除檔案
    </button>
  ) : null;

  if (variant === 'toolbar') {
    return (
      <div>
        <div className="flex flex-wrap items-center gap-3">
          {pickButton}
          {actions}
          {clearButton}
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded bg-red-950 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragActive ? 'border-lime-400 bg-lime-400/10' : 'border-term-border bg-black/40'
        }`}
      >
        <p className="font-bold text-zinc-200">
          {current ? `目前檔案：${current.name}` : '將 .dcm 檔案拖到這裡'}
        </p>
        <p className="mt-1 text-sm text-zinc-400">
          {current
            ? `${formatBytes(current.size)} — 檔案只留在你的瀏覽器`
            : '或點擊下方按鈕選取，檔案不會上傳到伺服器'}
        </p>
        <div className="mt-4 flex items-center justify-center gap-3">
          {pickButton}
          {clearButton}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded bg-red-950 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
