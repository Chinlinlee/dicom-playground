import pako from 'pako';

// Deflated Explicit VR Little Endian（1.2.840.10008.1.2.1.99）相容 shim：
// Cornerstone metadata 的 NATURALIZED 路徑（@dcmjs-org/legacy AsyncDicomReader）
// 未處理 deflated dataset，PixelData 無法建出 NATURALIZED metadata。
// 本專案在交給 loader 前先 inflate dataset 並把 TransferSyntaxUID 改寫為
// Explicit VR Little Endian，其餘 meta/dataset 原樣保留。
const DEFLATED_UID = '1.2.840.10008.1.2.1.99';
const EXPLICIT_LE_UID_PADDED = '1.2.840.10008.1.2.1\0'; // 19 chars + UI \0 padding = 20 bytes

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function u16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

/**
 * 若 Blob 是 DICOM Part 10 且 Transfer Syntax 為 Deflated Explicit VR LE，
 * 回傳 inflate 後的 Blob（TS UID 改寫為 Explicit VR LE）；否則原樣回傳。
 * 非 Part 10 或 meta 解析異常時不改動檔案，交由後續解析流程報錯。
 */
export async function inflateDeflatedPart10(file: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 132 || ascii(bytes, 128, 4) !== 'DICM') {
    return file;
  }

  // Meta（group 0002）恆為 Explicit VR LE，逐元素走訪找 (0002,0000) 與 (0002,0010)。
  let offset = 132;
  let groupLengthValueOffset = -1;
  let tsValueOffset = -1;
  let tsLength = 0;
  while (offset + 8 <= bytes.length) {
    const group = u16le(bytes, offset);
    if (group !== 0x0002) break;
    const element = u16le(bytes, offset + 2);
    const vr = ascii(bytes, offset + 4, 2);
    const longVr = ['OB', 'OW', 'OF', 'SQ', 'UC', 'UR', 'UT', 'UN'].includes(vr);
    const headerLength = longVr ? 12 : 8;
    const valueLength = longVr ? u32le(bytes, offset + 8) : u16le(bytes, offset + 6);
    if (valueLength === 0xffffffff) break;
    const valueOffset = offset + headerLength;
    if (element === 0x0000) groupLengthValueOffset = valueOffset;
    if (element === 0x0010) {
      tsValueOffset = valueOffset;
      tsLength = valueLength;
    }
    offset = valueOffset + valueLength;
  }

  if (tsValueOffset < 0 || groupLengthValueOffset < 0) {
    return file;
  }
  const transferSyntaxUid = ascii(bytes, tsValueOffset, tsLength).replace(/\0.*$/, '');
  if (transferSyntaxUid !== DEFLATED_UID) {
    return file;
  }

  const datasetStart = offset;
  const inflated = pako.inflateRaw(bytes.slice(datasetStart));

  const groupLengthDelta = EXPLICIT_LE_UID_PADDED.length - tsLength; // -2
  const head = bytes.slice(0, tsValueOffset);
  const headView = new DataView(head.buffer);
  headView.setUint32(groupLengthValueOffset, u32le(bytes, groupLengthValueOffset) + groupLengthDelta, true);
  // (0002,0010) 元素長度（valueOffset 前 2 bytes，uint16）同步改小，否則 parser 會多讀後續 bytes
  headView.setUint16(tsValueOffset - 2, tsLength + groupLengthDelta, true);
  const metaTail = bytes.slice(tsValueOffset + tsLength, datasetStart);
  const newUidBytes = new TextEncoder().encode(EXPLICIT_LE_UID_PADDED);

  return new Blob([head, newUidBytes, metaTail, inflated], { type: file.type });
}
