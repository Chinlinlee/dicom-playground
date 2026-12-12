import { useEffect, useMemo, useState } from 'react';
import { trackToolUse } from '../lib/analytics';
import { FilePicker } from './FilePicker';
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
    <tr className={row.isKeyField ? 'bg-amber-50' : ''}>
      <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-stone-700">
        {row.groupElement}
        {row.isKeyField && (
          <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
            關鍵欄位
          </span>
        )}
      </td>
      <td className="px-3 py-2 font-mono text-xs text-stone-500">{row.vr || '—'}</td>
      <td className="px-3 py-2 font-mono text-xs break-all text-stone-800">
        {row.value || <span className="text-stone-400">（空）</span>}
      </td>
      <td className="px-3 py-2 whitespace-nowrap">
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`複製 ${row.groupElement} 的值`}
          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700 hover:bg-stone-100"
        >
          複製
        </button>
        {copyError && (
          <p role="alert" className="mt-1 text-xs text-red-700">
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

  return (
    <div className="flex flex-col gap-4">
      <FilePicker onFileChange={setFile} />
      {file && (
        <p className="text-sm text-stone-600">
          已選取 {file.name}，標籤解析結果如下；解析失敗會直接顯示原因。
        </p>
      )}

      {!file && (
        <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white text-center">
          <p className="font-bold text-stone-700">標籤檢視器</p>
          <p className="text-sm text-stone-500">選取檔案後，全部標籤將在此列出，可搜尋、可複製。</p>
        </div>
      )}

      {file && !tagList && !error && (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-500">
          正在解析標籤…
        </p>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {tagList && (
        <>
          <section aria-label="關鍵欄位" className="rounded-lg border border-amber-300 bg-amber-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-stone-800">關鍵欄位</h2>
              {tagList.isCompressedTs && (
                <span className="rounded bg-blue-700 px-2 py-0.5 text-xs font-bold text-white">
                  壓縮格式
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-stone-700">
              Transfer Syntax：<span className="font-bold">{tagList.transferSyntax.name}</span>
              {tagList.transferSyntaxUid && (
                <>
                  {' '}
                  <span className="font-mono text-xs">({tagList.transferSyntaxUid})</span>
                </>
              )}
              <span className="text-stone-500">
                {' '}
                — 類別 {tagList.transferSyntax.category}，狀態 {tagList.transferSyntax.status}
              </span>
            </p>
            {tagList.transferSyntax.reason && (
              <p className="mt-1 text-sm text-red-700">{tagList.transferSyntax.reason}</p>
            )}
            <dl className="mt-3 grid gap-1 text-sm">
              {keyRows.map((row) => (
                <div key={row.tag} className="flex flex-wrap gap-x-2">
                  <dt className="font-mono text-xs text-stone-600">{row.groupElement}</dt>
                  <dd className="font-mono text-xs break-all text-stone-900">
                    {row.value || '（無此標籤或為空）'}
                    {row.isCompressedTs && (
                      <span className="ml-2 rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        壓縮格式
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <div>
            <label htmlFor="tag-search" className="text-sm font-bold text-stone-700">
              搜尋標籤
            </label>
            <input
              id="tag-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="依 tag 編號（如 0020）、VR 或值關鍵字搜尋"
              className="mt-1 w-full rounded border border-stone-300 bg-white px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-stone-500">
              顯示 {visibleRows.length} / {tagList.rows.length} 個標籤（像素資料不列示）
              {copiedTag && <span className="ml-2 text-green-700">已複製 {copiedTag} 的值</span>}
            </p>
          </div>

          {visibleRows.length === 0 ? (
            <p className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-500">
              沒有符合「{query}」的標籤，請更換搜尋關鍵字。
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-600">
                    <th scope="col" className="px-3 py-2">標籤</th>
                    <th scope="col" className="px-3 py-2">VR</th>
                    <th scope="col" className="px-3 py-2">值</th>
                    <th scope="col" className="px-3 py-2">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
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
