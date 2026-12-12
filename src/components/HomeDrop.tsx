import { useEffect, useRef, useState } from 'react';
import { saveCurrentFile } from '../lib/dicom/fileStore';

/**
 * 首頁全域拖放：把檔案拖到首頁任意處即存入跨頁檔案存放區並跳轉 Viewer，
 * Viewer 的 FilePicker 掛載時會自動讀回沿用檔案。儲存失敗時不跳轉，明確告知改至 Viewer 選檔。
 */
export function HomeDrop() {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counterRef = useRef(0);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      counterRef.current += 1;
      setDragging(true);
      setError(null);
    };
    const onDragOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      counterRef.current -= 1;
      if (counterRef.current <= 0) {
        counterRef.current = 0;
        setDragging(false);
      }
    };
    const onDrop = async (event: DragEvent) => {
      event.preventDefault();
      counterRef.current = 0;
      setDragging(false);
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      try {
        await saveCurrentFile(file);
        window.location.href = '/viewer';
      } catch {
        setError('瀏覽器儲存空間不足或無法使用，無法跨頁開啟。請直接到 Viewer 頁面選取檔案。');
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <>
      {dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/70"
          role="status"
        >
          <div className="mx-4 rounded-3xl border-2 border-dashed border-lime-400 px-10 py-12 text-center">
            <p className="text-2xl font-bold text-zinc-50">放開 — 在 Viewer 本機開啟</p>
            <p className="mt-2 text-sm text-zinc-400">檔案只留在你的瀏覽器，不會上傳</p>
          </div>
        </div>
      )}
      {error && (
        <div
          className="fixed bottom-20 left-1/2 z-50 w-max max-w-[90vw] -translate-x-1/2 rounded-lg border border-red-900 bg-red-950 px-4 py-3 text-sm text-red-200"
          role="alert"
        >
          {error}
        </div>
      )}
    </>
  );
}
