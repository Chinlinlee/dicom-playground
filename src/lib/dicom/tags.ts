import { data, type DicomElement } from 'dcmjs';
import { DicomParseError } from './parse';
import {
  classifyTransferSyntax,
  detectTransferSyntaxUid,
  type TransferSyntaxInfo,
} from './transferSyntax';

export interface DicomTagRow {
  /** 8 碼十六進位 tag，例如 '00100010' */
  tag: string;
  /** 格式化為 '(GGGG,EEEE)' */
  groupElement: string;
  /** Value Representation，例如 'UI'、'CS'；未知時為空字串 */
  vr: string;
  /** 顯示用值字串（過長截斷、序列與二進位值摘要化）；複製即複製此字串 */
  value: string;
  /** Patient/Study/Series/Instance UID、PatientID/Name、Modality、TransferSyntaxUID */
  isKeyField: boolean;
  /** 僅 TransferSyntaxUID 列在檔案為壓縮格式時為 true */
  isCompressedTs: boolean;
}

export interface DicomTagList {
  rows: DicomTagRow[];
  transferSyntaxUid: string | null;
  transferSyntax: TransferSyntaxInfo;
  /** Transfer Syntax 不是未壓縮四種（Implicit/Explicit LE、Explicit BE、Deflated）即視為壓縮 */
  isCompressedTs: boolean;
}

const PIXEL_DATA_TAG = '7FE00010';

const KEY_FIELD_TAGS: Record<string, true> = {
  '00020010': true, // TransferSyntaxUID
  '00080018': true, // SOPInstanceUID
  '00080060': true, // Modality
  '00100010': true, // PatientName
  '00100020': true, // PatientID
  '0020000D': true, // StudyInstanceUID
  '0020000E': true, // SeriesInstanceUID
};

const COMPRESSED_CATEGORIES: Record<string, true> = {
  rle: true,
  jpeg: true,
  'jpeg-lossless': true,
  'jpeg-ls': true,
  jpeg2000: true,
  htj2k: true,
  video: true,
  jpip: true,
  'jpeg2000-multicomponent': true,
};

/** Transfer Syntax 是否為壓縮格式（category 非 uncompressed/unknown）。 */
export function isCompressedTransferSyntax(uid: string | null | undefined): boolean {
  return COMPRESSED_CATEGORIES[classifyTransferSyntax(uid).category] === true;
}

function formatGroupElement(tag: string): string {
  return `(${tag.slice(0, 4)},${tag.slice(4)})`;
}

function truncate(text: string, max = 500): string {
  return text.length > max ? `${text.slice(0, max)}…（共 ${text.length} 字元）` : text;
}

function formatScalar(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.replace(/\0+$/, '').trim();
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Uint8Array) {
    return `[Binary: ${value.byteLength} bytes]`;
  }
  if (value instanceof ArrayBuffer) {
    return `[Binary: ${value.byteLength} bytes]`;
  }
  if (typeof value === 'object') {
    // PN 形式：{ Alphabetic, Ideographic?, Phonetic? }
    const personName = value as Record<string, unknown>;
    if ('Alphabetic' in personName || 'Ideographic' in personName || 'Phonetic' in personName) {
      return [personName.Alphabetic, personName.Ideographic, personName.Phonetic]
        .filter((part): part is string => typeof part === 'string' && part !== '')
        .join(' = ');
    }
    // 序列項目（內含 tag 字典）或其它物件：摘要化，不展開整包內容
    const keys = Object.keys(personName);
    if (keys.length > 0 && keys.every((key) => /^[0-9A-Fa-f]{8}$/.test(key))) {
      return `[序列項目：含 ${keys.length} 個標籤]`;
    }
    try {
      const json = JSON.stringify(value);
      return json === '{}' ? '[Binary]' : truncate(json);
    } catch {
      return '[無法顯示的值]';
    }
  }
  return String(value);
}

function formatValue(entry: DicomElement | undefined): string {
  if (!entry) return '';
  // dcmjs 1.x：{ vr, Value: [...] }（相容舊版 { value }）
  const raw: unknown = entry.Value !== undefined ? entry.Value : entry.value;
  if (raw === null || raw === undefined) return '';
  if (Array.isArray(raw)) {
    if (raw.length === 0) return '';
    const vr = entry.vr ?? '';
    if (vr === 'SQ') return `[序列：${raw.length} 個項目]`;
    return truncate(raw.map(formatScalar).join(' \\ '));
  }
  return truncate(formatScalar(raw));
}

function firstStringValue(dict: Record<string, DicomElement>, tag: string): string | null {
  const entry = dict[tag];
  const raw: unknown = entry?.Value !== undefined ? entry?.Value : entry?.value;
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first === null || first === undefined) return null;
  const text = formatScalar(first).trim();
  return text === '' ? null : text;
}

/**
 * 從 DICOM bytes 抽出全部標籤列（File Meta + Dataset，依 tag 排序）。
 * Pixel Data（7FE0,0010）依厚頁說明不列示（體積過大）。解析失敗丟
 * DicomParseError（訊息含原因），不回傳半成品假資料。
 */
export function extractTags(bytes: ArrayBuffer | Uint8Array): DicomTagList {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const detectedUid = detectTransferSyntaxUid(view);

  let merged: Record<string, DicomElement>;
  try {
    const message = data.DicomMessage.readFile(view) as unknown as {
      dict: Record<string, DicomElement>;
      meta?: Record<string, DicomElement>;
      metaDict?: Record<string, DicomElement>;
    };
    // dcmjs 1.x 執行期 meta 在 message.meta（型別上的 metaDict 僅相容舊版）
    merged = { ...(message.meta ?? message.metaDict ?? {}), ...message.dict };
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new DicomParseError(`無法解析 DICOM 檔案：${reason}`, cause);
  }

  const transferSyntaxUid =
    detectedUid ?? firstStringValue(merged, '00020010');
  const transferSyntax = classifyTransferSyntax(transferSyntaxUid);
  const compressed = isCompressedTransferSyntax(transferSyntaxUid);

  const rows: DicomTagRow[] = Object.keys(merged)
    .filter((tag) => tag.toUpperCase() !== PIXEL_DATA_TAG)
    .sort()
    .map((rawTag) => {
      const tag = rawTag.toUpperCase();
      const entry = merged[rawTag];
      return {
        tag,
        groupElement: formatGroupElement(tag),
        vr: entry?.vr ?? '',
        value: formatValue(entry),
        isKeyField: KEY_FIELD_TAGS[tag] === true,
        isCompressedTs: compressed && tag === '00020010',
      };
    });

  return { rows, transferSyntaxUid, transferSyntax, isCompressedTs: compressed };
}

/** 從使用者選取的 File/Blob 抽出全部標籤列（工具頁共用入口）。 */
export async function extractTagsFromFile(file: Blob): Promise<DicomTagList> {
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new DicomParseError(`讀取檔案失敗：${reason}`, cause);
  }
  return extractTags(bytes);
}
