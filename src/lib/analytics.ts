// GoatCounter 事件（自架，見 spec Q7）。
// 只送：工具使用事件 + transfer syntax 類別。絕不送檔名、標籤值或病人資訊。

export type ToolName = 'viewer' | 'tags' | 'snap' | 'faker';

interface GoatCounterGlobal {
  count: (args: { path: string; title?: string }) => void;
}

declare global {
  interface Window {
    goatcounter?: GoatCounterGlobal;
  }
}

export function trackToolUse(tool: ToolName, transferSyntaxCategory?: string): void {
  const goatcounter = window.goatcounter;
  if (!goatcounter) return;
  goatcounter.count({ path: `/event/tool/${tool}` });
  if (transferSyntaxCategory) {
    goatcounter.count({ path: `/event/transfer-syntax/${transferSyntaxCategory}` });
  }
}
