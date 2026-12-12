import { describe, expect, it } from 'vitest';
import {
  buildBatchItemName,
  cancelPending,
  createBatchQueue,
  expandFrames,
  formatExtension,
  markDone,
  markError,
  markProcessing,
  nextPendingIndex,
} from '../../src/lib/snap/batch';
import {
  collectFilesFromEntries,
  dedupeFiles,
  type FileSystemEntryLike,
} from '../../src/lib/snap/intake';

// Node 測試環境若有全域 File 則用之，否則以結構化替身代入（僅 name/size 被純邏輯使用）。
function fakeFile(name: string, size: number): File {
  const FileCtor = (globalThis as { File?: typeof File }).File;
  if (typeof FileCtor === 'function') {
    return new FileCtor(['x'.repeat(Math.max(0, size))], name);
  }
  return { name, size } as File;
}

function fileEntry(name: string, size: number, fail = false): FileSystemEntryLike {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file(success, error) {
      if (fail) error?.(new Error('讀取失敗'));
      else success(fakeFile(name, size));
    },
  };
}

function dirEntry(name: string, children: FileSystemEntryLike[], batches?: FileSystemEntryLike[][]): FileSystemEntryLike {
  let call = 0;
  return {
    isFile: false,
    isDirectory: true,
    name,
    file() {
      throw new Error('目錄不可讀為檔案');
    },
    createReader() {
      return {
        readEntries(success) {
          if (batches) {
            success(call < batches.length ? batches[call]! : []);
          } else {
            success(call === 0 ? children : []);
          }
          call += 1;
        },
      };
    },
  };
}

describe('expandFrames', () => {
  it('全部幀展開為 1..N', () => {
    expect(expandFrames(3, 'all')).toEqual([1, 2, 3]);
    expect(expandFrames(5, 'all')).toEqual([1, 2, 3, 4, 5]);
  });
  it('只轉首幀', () => {
    expect(expandFrames(3, 'first')).toEqual([1]);
  });
  it('總幀數為 0 時兩種模式皆為空', () => {
    expect(expandFrames(0, 'all')).toEqual([]);
    expect(expandFrames(0, 'first')).toEqual([]);
  });
  it('單幀時兩種模式皆為 [1]', () => {
    expect(expandFrames(1, 'all')).toEqual([1]);
    expect(expandFrames(1, 'first')).toEqual([1]);
  });
});

describe('formatExtension', () => {
  it('格式對應副檔名，JPEG 為 .jpg', () => {
    expect(formatExtension('png')).toBe('.png');
    expect(formatExtension('jpeg')).toBe('.jpg');
    expect(formatExtension('j2k')).toBe('.j2k');
  });
});

describe('buildBatchItemName', () => {
  it('序號補零至至少 4 碼，超過 9999 自然加寬', () => {
    expect(buildBatchItemName({ sequence: 1, sopInstanceUid: '1.2.3.12345678', frameNumber: 1, format: 'png' }))
      .toBe('0001-dicom-snap-12345678-frame1.png');
    expect(buildBatchItemName({ sequence: 10000, sopInstanceUid: '1.2.3.12345678', frameNumber: 2, format: 'jpeg' }))
      .toBe('10000-dicom-snap-12345678-frame2.jpg');
  });
  it('只取 UID 末 8 碼並清理非法字元，不含病人欄位', () => {
    const name = buildBatchItemName({
      sequence: 12,
      sopInstanceUid: 'TEST^PATIENT.1.2.840.87654321',
      frameNumber: 3,
      format: 'j2k',
    });
    expect(name).toBe('0012-dicom-snap-87654321-frame3.j2k');
    expect(name).not.toContain('TEST');
    expect(name).not.toContain('PATIENT');
    expect(name).not.toContain('^');
  });
  it('UID 缺失或清理後為空時以 unknown 代替', () => {
    expect(buildBatchItemName({ sequence: 1, sopInstanceUid: null, frameNumber: 1, format: 'png' }))
      .toBe('0001-dicom-snap-unknown-frame1.png');
    expect(buildBatchItemName({ sequence: 1, sopInstanceUid: '^^^///', frameNumber: 1, format: 'png' }))
      .toBe('0001-dicom-snap-unknown-frame1.png');
    expect(buildBatchItemName({ sequence: 1, sopInstanceUid: undefined, frameNumber: 1, format: 'png' }))
      .toBe('0001-dicom-snap-unknown-frame1.png');
  });
  it('同 UID 不同序號/幀不碰撞', () => {
    const uid = '1.2.840.113619.12345678';
    const names = [
      buildBatchItemName({ sequence: 1, sopInstanceUid: uid, frameNumber: 1, format: 'png' }),
      buildBatchItemName({ sequence: 1, sopInstanceUid: uid, frameNumber: 2, format: 'png' }),
      buildBatchItemName({ sequence: 2, sopInstanceUid: uid, frameNumber: 1, format: 'png' }),
    ];
    expect(new Set(names).size).toBe(3);
  });
});

describe('dedupeFiles', () => {
  it('依檔名＋大小去重並保留第一次出現者', () => {
    const a = { name: 'a.dcm', size: 10, marker: 'first' };
    const b = { name: 'a.dcm', size: 10, marker: 'second' };
    const c = { name: 'a.dcm', size: 11, marker: 'other-size' };
    const d = { name: 'b.dcm', size: 10, marker: 'other-name' };
    const result = dedupeFiles([a, b, c, d, a]);
    expect(result).toEqual([a, c, d]);
    expect(result[0]).toBe(a);
  });
  it('空清單回傳空陣列', () => {
    expect(dedupeFiles([])).toEqual([]);
  });
});

describe('批次佇列狀態機', () => {
  const files = () => [fakeFile('a.dcm', 3), fakeFile('b.dcm', 3), fakeFile('c.dcm', 3)];

  it('建立時全部 pending，nextPendingIndex 依序前進', () => {
    const queue = createBatchQueue(files());
    expect(queue.map((i) => i.status)).toEqual(['pending', 'pending', 'pending']);
    expect(nextPendingIndex(queue)).toBe(0);
    expect(nextPendingIndex(markDone(queue, 0))).toBe(1);
    expect(nextPendingIndex([])).toBe(-1);
  });
  it('處理中/完成標記且不更動原佇列', () => {
    const queue = createBatchQueue(files());
    const processing = markProcessing(queue, 1);
    expect(processing[1]?.status).toBe('processing');
    expect(queue[1]?.status).toBe('pending');
    expect(markDone(processing, 1)[1]?.status).toBe('done');
  });
  it('錯誤隔離：單項錯誤不阻擋其餘項目', () => {
    let queue = createBatchQueue(files());
    queue = markError(queue, 1, '不支援的 transfer syntax');
    expect(queue[1]).toMatchObject({ status: 'error', error: '不支援的 transfer syntax' });
    expect(nextPendingIndex(queue)).toBe(0);
    queue = markDone(queue, 0);
    expect(nextPendingIndex(queue)).toBe(2);
    expect(queue[1]?.status).toBe('error');
  });
  it('cancelPending 只取消 pending，已完成/錯誤/處理中不受影響', () => {
    let queue = createBatchQueue(files());
    queue = markDone(queue, 0);
    queue = markError(queue, 1, '非 DICOM 檔案');
    const cancelled = cancelPending(queue);
    expect(cancelled.map((i) => i.status)).toEqual(['done', 'error', 'cancelled']);
    expect(cancelled[1]?.error).toBe('非 DICOM 檔案');

    const withProcessing = markProcessing(createBatchQueue(files()), 0);
    expect(cancelPending(withProcessing).map((i) => i.status)).toEqual(['processing', 'cancelled', 'cancelled']);
  });
  it('索引越界時原樣回傳（不丟錯）', () => {
    const queue = createBatchQueue(files());
    expect(markDone(queue, 99)).toEqual(queue);
    expect(markError(queue, -1, 'x')).toEqual(queue);
  });
});

describe('collectFilesFromEntries', () => {
  it('遞迴收集巢狀目錄檔案且保持順序', async () => {
    const entries: FileSystemEntryLike[] = [
      fileEntry('root1.dcm', 3),
      dirEntry('sub', [
        fileEntry('inner1.dcm', 3),
        dirEntry('deep', [fileEntry('deep1.dcm', 3)]),
        fileEntry('inner2.dcm', 3),
      ]),
      fileEntry('root2.dcm', 3),
    ];
    const collected = await collectFilesFromEntries(entries);
    expect(collected.map((f) => f.name)).toEqual(['root1.dcm', 'inner1.dcm', 'deep1.dcm', 'inner2.dcm', 'root2.dcm']);
  });
  it('分批回傳的目錄條目會讀到空批為止', async () => {
    const entries = [dirEntry('sub', [], [[fileEntry('a.dcm', 1)], [fileEntry('b.dcm', 1)]])];
    const collected = await collectFilesFromEntries(entries);
    expect(collected.map((f) => f.name)).toEqual(['a.dcm', 'b.dcm']);
  });
  it('單檔 file() 失敗時跳過該項，不中斷其餘收集', async () => {
    const entries: FileSystemEntryLike[] = [
      fileEntry('ok1.dcm', 1),
      dirEntry('sub', [fileEntry('bad.dcm', 1, true), fileEntry('ok2.dcm', 1)]),
      fileEntry('ok3.dcm', 1, true),
      fileEntry('ok4.dcm', 1),
    ];
    const collected = await collectFilesFromEntries(entries);
    expect(collected.map((f) => f.name)).toEqual(['ok1.dcm', 'ok2.dcm', 'ok4.dcm']);
  });
  it('空條目回傳空陣列', async () => {
    await expect(collectFilesFromEntries([])).resolves.toEqual([]);
  });
});
