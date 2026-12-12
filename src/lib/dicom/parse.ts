import { data, type DicomElement } from 'dcmjs';
import {
  classifyTransferSyntax,
  detectTransferSyntaxUid,
  type TransferSyntaxInfo,
} from './transferSyntax';

export interface DicomSummary {
  transferSyntaxUid: string | null;
  transferSyntax: TransferSyntaxInfo;
  modality: string | null;
  rows: number | null;
  columns: number | null;
  numberOfFrames: number;
  patientId: string | null;
  studyInstanceUid: string | null;
  seriesInstanceUid: string | null;
  sopInstanceUid: string | null;
}

export class DicomParseError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'DicomParseError';
    this.cause = cause;
  }
}

function tagValue(dict: Record<string, DicomElement>, tag: string): unknown {
  const entry = dict[tag];
  // dcmjs 1.x：{ vr, Value: [...] }（相容舊版 { value }）
  let value: unknown = entry?.Value !== undefined ? entry.Value : entry?.value;
  if (Array.isArray(value)) value = value[0];
  return value;
}

function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\0+$/, '').trim();
  return text === '' ? null : text;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * 解析 DICOM bytes 回傳共用摘要（尺寸、幀數、modality、關鍵 UID、Transfer Syntax）。
 * 解析失敗丟 DicomParseError（訊息含原因），不回傳半成品假資料。
 */
export function parseDicom(bytes: ArrayBuffer | Uint8Array): DicomSummary {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

  const detectedUid = detectTransferSyntaxUid(view);

  let dict: Record<string, DicomElement>;
  let metaDict: Record<string, DicomElement> | undefined;
  try {
    const message = data.DicomMessage.readFile(view);
    dict = message.dict;
    metaDict = message.metaDict;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new DicomParseError(`無法解析 DICOM 檔案：${reason}`, cause);
  }

  const transferSyntaxUid =
    detectedUid ??
    toStringOrNull(tagValue(metaDict ?? {}, '00020010')) ??
    toStringOrNull(tagValue(dict, '00020010'));

  const frames = toNumberOrNull(tagValue(dict, '00280008'));

  return {
    transferSyntaxUid,
    transferSyntax: classifyTransferSyntax(transferSyntaxUid),
    modality: toStringOrNull(tagValue(dict, '00080060')),
    rows: toNumberOrNull(tagValue(dict, '00280010')),
    columns: toNumberOrNull(tagValue(dict, '00280011')),
    numberOfFrames: frames !== null && frames > 0 ? Math.trunc(frames) : 1,
    patientId: toStringOrNull(tagValue(dict, '00100020')),
    studyInstanceUid: toStringOrNull(tagValue(dict, '0020000D')),
    seriesInstanceUid: toStringOrNull(tagValue(dict, '0020000E')),
    sopInstanceUid: toStringOrNull(tagValue(dict, '00080018')),
  };
}

/** 從使用者選取的 File/Blob 解析摘要（Task 4 的沿用store與各工具頁共用入口）。 */
export async function parseDicomFile(file: Blob): Promise<DicomSummary> {
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new DicomParseError(`讀取檔案失敗：${reason}`, cause);
  }
  return parseDicom(bytes);
}
