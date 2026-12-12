export function ToolPlaceholder({ title }: { title: string }) {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-stone-300 bg-stone-50 text-center">
      <p className="font-bold text-stone-700">{title}</p>
      <p className="text-sm text-stone-500">將 .dcm 檔案拖到這裡（工具建置中）</p>
    </div>
  );
}
