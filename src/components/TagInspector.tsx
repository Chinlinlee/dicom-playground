import { useEffect, useMemo, useRef, useState } from 'react';
import { trackToolUse } from '../lib/analytics';
import { FilePicker, type FilePickerHandle } from './FilePicker';
import { DicomParseError } from '../lib/dicom/parse';
import { extractTagsFromFile, type DicomTagList, type DicomTagRow } from '../lib/dicom/tags';

function TagRowView({
  row,
  onCopied,
}: {
  row: DicomTagRow;
  onCopied: (tag: string) => void;
}) {
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleCopy = async () => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(row.value);
      onCopied(row.tag);
    } catch {
      setCopyError('複製失敗：瀏覽器未允許寫入剪貼簿，請手動選取值複製。');
    }
  };

  return (
    <tr className={row.isKeyField ? 'bg-lime-400/10' : ''}>
      <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-zinc-200">
        {row.groupElement}
        {row.isKeyField && (
          <span className="ml-2 rounded bg-lime-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
            關鍵欄位
          </span>
        )}
      </td>
      <td className="px-3 py-2 font-mono text-xs text-zinc-400">{row.vr || '—'}</td>
      <td className="px-3 py-2 font-mono text-xs break-all text-zinc-100">
        {row.value || <span className="text-zinc-500">（空）</span>}
      </td>
      <td className="px-3 py-2 whitespace-nowrap">
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`複製 ${row.groupElement} 的值`}
          className="border border-term-border px-2 py-1 text-xs text-zinc-200 hover:bg-lime-400/10 hover:text-lime-100"
        >
          複製
        </button>
        {copyError && (
          <p role="alert" className="mt-1 text-xs text-red-300">
            {copyError}
          </p>
        )}
      </td>
    </tr>
  );
}

export function TagInspector() {
  const [file, setFile] = useState<File | null>(null);
  const [tagList, setTagList] = useState<DicomTagList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const pickerRef = useRef<FilePickerHandle | null>(null);
  const dragCounterRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTagList(null);
    setError(null);
    setCopiedTag(null);
    if (!file) return;
    (async () => {
      try {
        const result = await extractTagsFromFile(file);
        if (!cancelled) {
          setTagList(result);
          trackToolUse('tags', result.transferSyntax.category);
        }
      } catch (cause) {
        if (cancelled) return;
        const reason =
          cause instanceof DicomParseError
            ? cause.message
            : cause instanceof Error
              ? `無法解析 DICOM 檔案：${cause.message}`
              : `無法解析 DICOM 檔案：${String(cause)}`;
        setError(reason);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const keyRows = useMemo(
    () => tagList?.rows.filter((row) => row.isKeyField) ?? [],
    [tagList],
  );

  const visibleRows = useMemo(() => {
    if (!tagList) return [];
    const needle = query.trim().toLowerCase();
    if (needle === '') return tagList.rows;
    return tagList.rows.filter(
      (row) =>
        row.tag.toLowerCase().includes(needle) ||
        row.groupElement.toLowerCase().includes(needle) ||
        row.vr.toLowerCase().includes(needle) ||
        row.value.toLowerCase().includes(needle),
    );
  }, [tagList, query]);

  const handleCopied = (tag: string) => {
    setCopiedTag(tag);
  };

  // 工具操作區拖放：僅 Files 拖曳觸發，計數避免子元素進出造成閃爍（仿 Viewer）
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
      <FilePicker ref={pickerRef} variant="toolbar" onFileChange={setFile} />

      {file && !tagList && !error && (
        <p className="border border-term-border bg-black/40 px-4 py-3 text-sm text-zinc-400">
          正在解析標籤…
        </p>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {tagList && (
        <>
          <section aria-label="關鍵欄位" className="border border-term-border bg-black/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-zinc-100">關鍵欄位</h2>
              {tagList.isCompressedTs && (
                <span className="rounded bg-lime-400 px-2 py-0.5 text-xs font-bold text-stone-950">
                  壓縮格式
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-zinc-200">
              Transfer Syntax：<span className="font-bold">{tagList.transferSyntax.name}</span>
              {tagList.transferSyntaxUid && (
                <>
                  {' '}
                  <span className="font-mono text-xs">({tagList.transferSyntaxUid})</span>
                </>
              )}
              <span className="text-zinc-400">
                {' '}
                — 類別 {tagList.transferSyntax.category}，狀態 {tagList.transferSyntax.status}
              </span>
            </p>
            {tagList.transferSyntax.reason && (
              <p className="mt-1 text-sm text-red-300">{tagList.transferSyntax.reason}</p>
            )}
            <dl className="mt-3 grid gap-1 text-sm">
              {keyRows.map((row) => (
                <div key={row.tag} className="flex flex-wrap gap-x-2">
                  <dt className="font-mono text-xs text-zinc-300">{row.groupElement}</dt>
                  <dd className="font-mono text-xs break-all text-zinc-50">
                    {row.value || '（無此標籤或為空）'}
                    {row.isCompressedTs && (
                      <span className="ml-2 rounded bg-lime-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
                        壓縮格式
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <div>
            <label htmlFor="tag-search" className="text-sm font-bold text-zinc-200">
              搜尋標籤
            </label>
            <input
              id="tag-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="依 tag 編號（如 0020）、VR 或值關鍵字搜尋"
              className="mt-1 w-full border border-term-border bg-black/40 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-lime-400 focus:outline-none"
            />
            <p className="mt-1 text-xs text-zinc-400">
              顯示 {visibleRows.length} / {tagList.rows.length} 個標籤（像素資料不列示）
              {copiedTag && <span className="ml-2 text-lime-300">已複製 {copiedTag} 的值</span>}
            </p>
          </div>

          {visibleRows.length === 0 ? (
            <p className="border border-term-border bg-black/40 px-4 py-3 text-sm text-zinc-400">
              沒有符合「{query}」的標籤，請更換搜尋關鍵字。
            </p>
          ) : (
            <div className="overflow-x-auto border border-term-border bg-black/40">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-term-border text-xs text-zinc-400">
                    <th scope="col" className="px-3 py-2">標籤</th>
                    <th scope="col" className="px-3 py-2">VR</th>
                    <th scope="col" className="px-3 py-2">值</th>
                    <th scope="col" className="px-3 py-2">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-term-border">
                  {visibleRows.map((row) => (
                    <TagRowView key={row.tag} row={row} onCopied={handleCopied} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
