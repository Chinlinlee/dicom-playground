import { useState } from 'react';
import { FilePicker } from './FilePicker';

/**
 * 工具頁共用外殼：檔案選取/沿用（Task 4）。
 * 各工具的解析與渲染在後續任務接上（Viewer/Tags/Snap/Faker 各自的 island）。
 */
export function ToolShell({ title }: { title: string }) {
  const [file, setFile] = useState<File | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <FilePicker onFileChange={setFile} />
      <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 text-center">
        <p className="font-bold text-zinc-200">{title}</p>
        <p className="text-sm text-zinc-400">
          {file
            ? `已選取 ${file.name}，工具功能建置中（檔案已可在工具頁之間沿用）。`
            : '選取檔案後，工具功能將在此顯示。'}
        </p>
      </div>
    </div>
  );
}
