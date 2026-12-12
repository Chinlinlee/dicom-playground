// Snap 批次純邏輯：幀展開、批次檔名、檔案層佇列狀態機。
// 不依賴 DOM/WebAssembly/React；批次佇列只存在 Snap 頁面記憶體，
// 絕不寫入 fileStore/IndexedDB，也不發出跨頁檔案變更事件。

/** 批次幀範圍：`all` 為全部幀，`first` 只轉首幀。 */
export type FrameMode = 'all' | 'first';

/** 批次輸出格式；一次執行共用同一格式（J2K 是否交付由 encoder spike 決定）。 */
export type BatchOutputFormat = 'png' | 'jpeg' | 'j2k';

/**
 * 將總幀數展開為 1-based 幀號清單。
 * `all` => 1..N；`first` => [1]；frameCount 為 0（或負數）=> []。
 */
export function expandFrames(frameCount: number, mode: FrameMode): number[] {
  const count = Math.trunc(frameCount);
  if (!Number.isFinite(count) || count <= 0) return [];
  if (mode === 'first') return [1];
  return Array.from({ length: count }, (_, i) => i + 1);
}

/** 格式對應副檔名：JPEG 以 `.jpg` 呈現，其餘與格式名相同。 */
export function formatExtension(format: BatchOutputFormat): '.png' | '.jpg' | '.j2k' {
  switch (format) {
    case 'jpeg':
      return '.jpg';
    case 'j2k':
      return '.j2k';
    case 'png':
    default:
      return '.png';
  }
}

/**
 * 批次項目檔名：`<序號>-dicom-snap-<UID 末 8 碼>-frame<N><ext>`。
 * 序號至少 4 碼（不足補零，超過 9999 時自然加寬）；UID 清理規則與
 * `buildSnapFilename`（export.ts）一致：移除非 [A-Za-z0-9.-] 字元、
 * 取末 8 碼，清理後為空時以 `unknown` 代替。絕不含病人姓名/ID 等欄位。
 */
export function buildBatchItemName(input: {
  /** 1-based 批次序號（第幾個檔案）。 */
  sequence: number;
  sopInstanceUid: string | null | undefined;
  /** 1-based 幀號。 */
  frameNumber: number;
  format: BatchOutputFormat;
}): string {
  const sequence = Math.max(0, Math.trunc(input.sequence));
  const seq = String(Number.isFinite(sequence) ? sequence : 0).padStart(4, '0');
  const cleaned = (input.sopInstanceUid ?? '').replace(/[^A-Za-z0-9.-]/g, '');
  const tail = cleaned.length > 0 ? cleaned.slice(-8) : 'unknown';
  const frame = Math.max(1, Math.trunc(input.frameNumber) || 1);
  return `${seq}-dicom-snap-${tail}-frame${frame}${formatExtension(input.format)}`;
}

/** 批次佇列項目狀態。 */
export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled';

/** 批次佇列單一檔案項目（檔案層級，一檔一項；錯誤隔離至項目本身）。 */
export interface BatchItem {
  file: File;
  status: BatchItemStatus;
  error?: string;
}

/** 由檔案清單建立佇列（全部 `pending`），不更動入參陣列。 */
export function createBatchQueue(files: readonly File[]): BatchItem[] {
  return files.map((file) => ({ file, status: 'pending' as const }));
}

/** 回傳下一個 `pending` 項目的索引；無未處理項目時回傳 -1。 */
export function nextPendingIndex(queue: readonly BatchItem[]): number {
  return queue.findIndex((item) => item.status === 'pending');
}

/** 不可變更新單一項目；索引越界時原樣回傳佇列。 */
function withItem(queue: readonly BatchItem[], index: number, patch: Partial<BatchItem>): BatchItem[] {
  if (!Number.isInteger(index) || index < 0 || index >= queue.length) return [...queue];
  return queue.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

/** 標記項目為處理中（並清除先前錯誤訊息）。 */
export function markProcessing(queue: readonly BatchItem[], index: number): BatchItem[] {
  const next = withItem(queue, index, { status: 'processing' });
  if (index >= 0 && index < next.length) delete next[index]?.error;
  return next;
}

/** 標記項目完成（並清除錯誤訊息）。 */
export function markDone(queue: readonly BatchItem[], index: number): BatchItem[] {
  const next = withItem(queue, index, { status: 'done' });
  if (index >= 0 && index < next.length) delete next[index]?.error;
  return next;
}

/** 標記項目錯誤並記錄原因；同批其餘項目不受影響、可繼續處理。 */
export function markError(queue: readonly BatchItem[], index: number, message: string): BatchItem[] {
  return withItem(queue, index, { status: 'error', error: message });
}

/**
 * 取消所有尚未處理的項目（`pending` -> `cancelled`）；
 * 處理中（`processing`）及已完成（`done`/`error`/`cancelled`）項目原樣保留。
 */
export function cancelPending(queue: readonly BatchItem[]): BatchItem[] {
  return queue.map((item) => (item.status === 'pending' ? { ...item, status: 'cancelled' as const } : item));
}
