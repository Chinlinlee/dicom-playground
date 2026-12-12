import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCurrentFile,
  FileStoreError,
  loadCurrentFile,
  saveCurrentFile,
} from '../../src/lib/dicom/fileStore';

beforeEach(async () => {
  await clearCurrentFile();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fileStore', () => {
  it('無紀錄時 load 回傳 null', async () => {
    await expect(loadCurrentFile()).resolves.toBeNull();
  });

  it('存入後可讀回相同檔名與內容', async () => {
    const file = new File(['dicom-bytes'], 'sample.dcm', { type: 'application/dicom' });
    await saveCurrentFile(file);

    const stored = await loadCurrentFile();
    expect(stored?.name).toBe('sample.dcm');
    expect(stored?.blob.type).toBe('application/dicom');
    expect(await stored!.blob.text()).toBe('dicom-bytes');
    expect(stored!.savedAt).toBeGreaterThan(0);
  });

  it('再次存入會覆寫前一個檔案', async () => {
    await saveCurrentFile(new File(['one'], 'one.dcm'));
    await saveCurrentFile(new File(['two-two'], 'two.dcm'));

    const stored = await loadCurrentFile();
    expect(stored?.name).toBe('two.dcm');
    expect(await stored!.blob.text()).toBe('two-two');
  });

  it('清除後讀不到檔案', async () => {
    await saveCurrentFile(new File(['bye'], 'bye.dcm'));
    await clearCurrentFile();
    await expect(loadCurrentFile()).resolves.toBeNull();
  });

  it('IndexedDB 不可用時丟 FileStoreError（不冒充成功）', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(loadCurrentFile()).rejects.toBeInstanceOf(FileStoreError);
    await expect(saveCurrentFile(new File(['x'], 'x.dcm'))).rejects.toBeInstanceOf(
      FileStoreError,
    );
  });
});
