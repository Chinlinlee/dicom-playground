export type FrameMode = 'all' | 'first';

export type BatchOutputFormat = 'png' | 'jpeg' | 'j2k';

export function expandFrames(frameCount: number, mode: FrameMode): number[] {
  const count = Math.trunc(frameCount);
  if (!Number.isFinite(count) || count <= 0) return [];
  if (mode === 'first') return [1];
  return Array.from({ length: count }, (_, i) => i + 1);
}

export function formatExtension(format: BatchOutputFormat): '.png' | '.jpg' | '.j2k' {
  switch (format) {
    case 'jpeg':
      return '.jpg';
    case 'j2k':
      return '.j2k';
    case 'png':
    default:
      return '.png';
  }
}

export function buildBatchItemName(input: {
  sequence: number;
  sopInstanceUid: string | null | undefined;
  frameNumber: number;
  format: BatchOutputFormat;
}): string {
  const sequence = Math.max(0, Math.trunc(input.sequence));
  const seq = String(Number.isFinite(sequence) ? sequence : 0).padStart(4, '0');
  const cleaned = (input.sopInstanceUid ?? '').replace(/[^A-Za-z0-9.-]/g, '');
  const tail = cleaned.length > 0 ? cleaned.slice(-8) : 'unknown';
  const frame = Math.max(1, Math.trunc(input.frameNumber) || 1);
  return `${seq}-dicom-snap-${tail}-frame${frame}${formatExtension(input.format)}`;
}

export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled';

export interface BatchItem {
  file: File;
  status: BatchItemStatus;
  error?: string;
}

export function createBatchQueue(files: readonly File[]): BatchItem[] {
  return files.map((file) => ({ file, status: 'pending' as const }));
}

export function nextPendingIndex(queue: readonly BatchItem[]): number {
  return queue.findIndex((item) => item.status === 'pending');
}

function withItem(queue: readonly BatchItem[], index: number, patch: Partial<BatchItem>): BatchItem[] {
  if (!Number.isInteger(index) || index < 0 || index >= queue.length) return [...queue];
  return queue.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

export function markProcessing(queue: readonly BatchItem[], index: number): BatchItem[] {
  const next = withItem(queue, index, { status: 'processing' });
  if (index >= 0 && index < next.length) delete next[index]?.error;
  return next;
}

export function markDone(queue: readonly BatchItem[], index: number): BatchItem[] {
  const next = withItem(queue, index, { status: 'done' });
  if (index >= 0 && index < next.length) delete next[index]?.error;
  return next;
}

export function markError(queue: readonly BatchItem[], index: number, message: string): BatchItem[] {
  return withItem(queue, index, { status: 'error', error: message });
}

export function cancelPending(queue: readonly BatchItem[]): BatchItem[] {
  return queue.map((item) => (item.status === 'pending' ? { ...item, status: 'cancelled' as const } : item));
}
