// 跨工具頁檔案沿用：IndexedDB 存目前檔案（Q3）。
// 儲存不可用/配額不足時丟 FileStoreError，呼叫方必須退回「重新選檔」可恢復狀態，不冒充成功。

export interface StoredFile {
  name: string;
  blob: Blob;
  savedAt: number;
}

interface StoredRecord {
  id: string;
  name: string;
  type: string;
  data: ArrayBuffer;
  savedAt: number;
}

export class FileStoreError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'FileStoreError';
    this.cause = cause;
  }
}

const DB_NAME = 'dicom-playground';
const STORE_NAME = 'current-file';
const RECORD_ID = 'current';

function reasonOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function openDb(): Promise<IDBDatabase> {
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>();
  let request: IDBOpenDBRequest;
  try {
    request = globalThis.indexedDB.open(DB_NAME, 1);
  } catch (cause) {
    reject(new FileStoreError(`IndexedDB 無法使用：${reasonOf(cause)}`, cause));
    return promise;
  }
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () =>
    reject(new FileStoreError(`IndexedDB 無法使用：${reasonOf(request.error)}`, request.error));
  return promise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () =>
    reject(new FileStoreError(`IndexedDB 操作失敗：${reasonOf(request.error)}`, request.error));
  return promise;
}

export async function saveCurrentFile(file: File): Promise<void> {
  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch (cause) {
    throw new FileStoreError(`讀取檔案失敗：${reasonOf(cause)}`, cause);
  }

  const db = await openDb();
  try {
    const record: StoredRecord = {
      id: RECORD_ID,
      name: file.name,
      type: file.type,
      data,
      savedAt: Date.now(),
    };
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await requestToPromise(tx.objectStore(STORE_NAME).put(record));
  } catch (cause) {
    if (cause instanceof FileStoreError) throw cause;
    throw new FileStoreError(`儲存檔案失敗（可能空間不足）：${reasonOf(cause)}`, cause);
  } finally {
    db.close();
  }
}

export async function loadCurrentFile(): Promise<StoredFile | null> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const record = await requestToPromise(tx.objectStore(STORE_NAME).get(RECORD_ID));
    if (!record) return null;
    return {
      name: record.name,
      blob: new Blob([record.data], { type: record.type }),
      savedAt: record.savedAt,
    };
  } finally {
    db.close();
  }
}

/** 跨工具頁檔案變更事件：layout 的 session 面板據此同步顯示目前檔案。 */
export const CURRENT_FILE_EVENT = 'dicom-playground:current-file';

export interface CurrentFileEventDetail {
  name: string;
  size: number;
}

export function emitCurrentFileChange(file: { name: string; size: number } | null): void {
  globalThis.dispatchEvent(
    new CustomEvent<CurrentFileEventDetail | null>(CURRENT_FILE_EVENT, { detail: file }),
  );
}

export async function clearCurrentFile(): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await requestToPromise(tx.objectStore(STORE_NAME).delete(RECORD_ID));
  } finally {
    db.close();
  }
}
