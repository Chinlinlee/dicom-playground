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

export interface FileSystemDirectoryReaderLike {
  readEntries(
    successCallback: (entries: FileSystemEntryLike[]) => void,
    errorCallback?: (error: unknown) => void,
  ): void;
}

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
 * 目錄以其 `createReader().readEntries` 分批讀取直到空批為止（瀏覽器慣例）。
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
  }

  for (const entry of entries) {
    await visit(entry);
  }
  return files;
}
