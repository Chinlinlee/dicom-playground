// Transfer Syntax 支援判定（PRD §4）。
// status: supported=已宣稱支援（須以 fixture 實測）、conditional=待實測定案、unsupported=明確不支援。
// 未經實測的格式不得改為 supported（見 spec Boundaries）。

export type TransferSyntaxCategory =
  | 'uncompressed'
  | 'rle'
  | 'jpeg'
  | 'jpeg-lossless'
  | 'jpeg-ls'
  | 'jpeg2000'
  | 'htj2k'
  | 'video'
  | 'jpip'
  | 'jpeg2000-multicomponent'
  | 'unknown';

export type TransferSyntaxStatus = 'supported' | 'conditional' | 'unsupported';

export type CodecKey = 'rle' | 'jpeg' | 'jpeg-ls' | 'jpeg2000' | 'htj2k' | null;

export interface TransferSyntaxInfo {
  uid: string | null;
  name: string;
  category: TransferSyntaxCategory;
  status: TransferSyntaxStatus;
  codec: CodecKey;
  reason?: string;
}

type TableEntry = Omit<TransferSyntaxInfo, 'uid'>;

const TABLE: Record<string, TableEntry> = {
  // 未壓縮
  '1.2.840.10008.1.2': { name: 'Implicit VR Little Endian', category: 'uncompressed', status: 'supported', codec: null },
  '1.2.840.10008.1.2.1': { name: 'Explicit VR Little Endian', category: 'uncompressed', status: 'supported', codec: null },
  '1.2.840.10008.1.2.2': { name: 'Explicit VR Big Endian', category: 'uncompressed', status: 'supported', codec: null },
  '1.2.840.10008.1.2.1.99': { name: 'Deflated Explicit VR Little Endian', category: 'uncompressed', status: 'supported', codec: null },
  // RLE
  '1.2.840.10008.1.2.5': { name: 'RLE Lossless', category: 'rle', status: 'supported', codec: 'rle' },
  // JPEG
  '1.2.840.10008.1.2.4.50': { name: 'JPEG Baseline (Process 1)', category: 'jpeg', status: 'supported', codec: 'jpeg' },
  '1.2.840.10008.1.2.4.51': { name: 'JPEG Extended (Process 2/4)', category: 'jpeg', status: 'supported', codec: 'jpeg' },
  '1.2.840.10008.1.2.4.57': { name: 'JPEG Lossless (Process 14)', category: 'jpeg-lossless', status: 'supported', codec: 'jpeg' },
  '1.2.840.10008.1.2.4.70': { name: 'JPEG Lossless', category: 'jpeg-lossless', status: 'supported', codec: 'jpeg' },
  // JPEG-LS
  '1.2.840.10008.1.2.4.80': { name: 'JPEG-LS Lossless', category: 'jpeg-ls', status: 'supported', codec: 'jpeg-ls' },
  '1.2.840.10008.1.2.4.81': { name: 'JPEG-LS Near-lossless', category: 'jpeg-ls', status: 'supported', codec: 'jpeg-ls' },
  // JPEG 2000（Part 1）
  '1.2.840.10008.1.2.4.90': { name: 'JPEG 2000 Lossless', category: 'jpeg2000', status: 'supported', codec: 'jpeg2000' },
  '1.2.840.10008.1.2.4.91': { name: 'JPEG 2000 Lossy', category: 'jpeg2000', status: 'supported', codec: 'jpeg2000' },
  // HTJ2K：條件式支援，Task 8 以 OpenJPH 實測後才能轉 supported（Q5）
  '1.2.840.10008.1.2.4.201': {
    name: 'HTJ2K Lossless',
    category: 'htj2k',
    status: 'conditional',
    codec: 'htj2k',
    reason: 'HTJ2K 尚未實測（Task 8 spike），未通過前不宣稱支援',
  },
  '1.2.840.10008.1.2.4.202': {
    name: 'HTJ2K Lossy',
    category: 'htj2k',
    status: 'conditional',
    codec: 'htj2k',
    reason: 'HTJ2K 尚未實測（Task 8 spike），未通過前不宣稱支援',
  },
  // JPEG 2000 Part 2 Multicomponent：未確證，不得宣稱支援
  '1.2.840.10008.1.2.4.92': {
    name: 'JPEG 2000 Part 2 Multicomponent Lossless',
    category: 'jpeg2000-multicomponent',
    status: 'unsupported',
    codec: null,
    reason: 'JPEG 2000 Part 2 Multicomponent 尚未確證支援',
  },
  '1.2.840.10008.1.2.4.93': {
    name: 'JPEG 2000 Part 2 Multicomponent Lossy',
    category: 'jpeg2000-multicomponent',
    status: 'unsupported',
    codec: null,
    reason: 'JPEG 2000 Part 2 Multicomponent 尚未確證支援',
  },
  // JPIP
  '1.2.840.10008.1.2.4.94': { name: 'JPIP', category: 'jpip', status: 'unsupported', codec: null, reason: '瀏覽器無 JPIP codec' },
  '1.2.840.10008.1.2.4.95': { name: 'JPIP Deflate', category: 'jpip', status: 'unsupported', codec: null, reason: '瀏覽器無 JPIP codec' },
  // MPEG 影片
  '1.2.840.10008.1.2.4.100': { name: 'MPEG-2 MPML', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
  '1.2.840.10008.1.2.4.101': { name: 'MPEG-2 MPHL', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
  '1.2.840.10008.1.2.4.102': { name: 'MPEG-4 HP41', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
  '1.2.840.10008.1.2.4.103': { name: 'MPEG-4 HP41 3D', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
  '1.2.840.10008.1.2.4.104': { name: 'MPEG-4 HP41 CD', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
  '1.2.840.10008.1.2.4.105': { name: 'MPEG-4 HP41 3D CD', category: 'video', status: 'unsupported', codec: null, reason: 'MPEG 影片格式無瀏覽器 codec' },
};

export function classifyTransferSyntax(uid: string | null | undefined): TransferSyntaxInfo {
  const normalized = uid?.trim().replace(/\0+$/, '') || null;
  if (!normalized) {
    return {
      uid: null,
      name: '未知',
      category: 'unknown',
      status: 'unsupported',
      codec: null,
      reason: '檔案缺少 Transfer Syntax UID（0002,0010）',
    };
  }
  const entry = TABLE[normalized];
  if (entry) {
    return { uid: normalized, ...entry };
  }
  return {
    uid: normalized,
    name: '未知',
    category: 'unknown',
    status: 'unsupported',
    codec: null,
    reason: `未知的 Transfer Syntax UID：${normalized}`,
  };
}

export function isSupportedTransferSyntax(uid: string | null | undefined): boolean {
  return classifyTransferSyntax(uid).status === 'supported';
}

const LONG_LENGTH_VRS = new Set(['OB', 'OW', 'OF', 'SQ', 'UC', 'UN', 'UR', 'UT']);

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

/**
 * 只讀 File Meta（group 0002）取出 TransferSyntaxUID，不解析整個 dataset。
 * 非 Part 10（缺 128-byte preamble + DICM）或 meta 不完整時回傳 null。
 */
export function detectTransferSyntaxUid(bytes: Uint8Array): string | null {
  if (bytes.length < 132) return null;
  if (bytes[128] !== 0x44 || bytes[129] !== 0x49 || bytes[130] !== 0x43 || bytes[131] !== 0x4d) {
    return null; // 'DICM'
  }

  let offset = 132;
  let metaEnd = bytes.length;

  for (let i = 0; i < 64; i++) {
    if (offset + 8 > bytes.length || offset + 8 > metaEnd) break;
    const group = readUint16LE(bytes, offset);
    if (group !== 0x0002) break;
    const element = readUint16LE(bytes, offset + 2);
    const vr = String.fromCharCode(bytes[offset + 4], bytes[offset + 5]);
    let headerLength: number;
    let valueLength: number;
    if (LONG_LENGTH_VRS.has(vr)) {
      if (offset + 12 > bytes.length) break;
      valueLength = readUint32LE(bytes, offset + 8);
      headerLength = 12;
    } else {
      valueLength = readUint16LE(bytes, offset + 6);
      headerLength = 8;
    }
    if (valueLength === 0xffffffff) break;

    const valueStart = offset + headerLength;
    const valueEnd = valueStart + valueLength;
    if (valueEnd > bytes.length) break;

    if (element === 0x0000 && valueLength === 4) {
      // (0002,0000) File Meta Information Group Length
      metaEnd = valueEnd + readUint32LE(bytes, valueStart);
    } else if (element === 0x0010) {
      const raw = new TextDecoder('ascii').decode(bytes.subarray(valueStart, valueEnd));
      return raw.replace(/\0+$/, '').trim() || null;
    }

    offset = valueEnd;
  }
  return null;
}
