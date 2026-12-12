// Snap 批次攝入純邏輯：檔案去重與拖放條目遞迴收集。
// 不依賴 DOM/React；UI 層負責以 `webkitGetAsEntry()` 取得條目後呼叫本模組。

/**
 * 依「檔名＋大小」去重，保留第一次出現者（沿用舊站規則）。
 * 純函式：不更動入參，順序不變。
 */
export function dedupeFiles<T extends { name: string; size: number }>(files: readonly T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const file of files) {
    const key = `${file.name}_${file.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(file);
  }
  return result;
}

/** 目錄讀取器（對應瀏覽器 DirectoryReader 的最小結構）。 */
export interface FileSystemDirectoryReaderLike {
  readEntries(
    successCallback: (entries: FileSystemEntryLike[]) => void,
    errorCallback?: (error: unknown) => void,
  ): void;
}

/** 檔案系統條目最小結構（對應瀏覽器 FileSystemEntry 子集）。 */
export interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file: (
    successCallback: (file: File) => void,
    errorCallback?: (error: unknown) => void,
  ) => void;
  createReader?: () => FileSystemDirectoryReaderLike;
}

/**
 * 遞迴收集條目清單中的所有檔案並保持原順序（深度優先、依條目出現順序）。
 * 目錄以其 `createReader().readEntries` 分批讀取直到空批為止（瀏覽器慣例）；
 * 單一條目的 `file()` 失敗時跳過該條目，不中斷整批收集。
 */
export async function collectFilesFromEntries(entries: readonly FileSystemEntryLike[]): Promise<File[]> {
  const files: File[] = [];

  async function visit(entry: FileSystemEntryLike): Promise<void> {
    if (entry.isFile) {
      try {
        const { promise, resolve, reject } = Promise.withResolvers<File>();
        entry.file(resolve, reject);
        files.push(await promise);
      } catch {
        // 單檔讀取失敗僅跳過該項，不影響其餘檔案（錯誤隔離）。
      }
      return;
    }
    if (entry.isDirectory && typeof entry.createReader === 'function') {
      const reader = entry.createReader();
      for (;;) {
        const { promise, resolve, reject } = Promise.withResolvers<FileSystemEntryLike[]>();
        reader.readEntries(resolve, reject);
        const batch = await promise.catch(() => []);
        if (batch.length === 0) break;
        for (const child of batch) {
          await visit(child);
        }
      }
    }
    // 非檔案亦非目錄（或目錄無讀取器）時忽略該條目。
  }

  for (const entry of entries) {
    await visit(entry);
  }
  return files;
}
