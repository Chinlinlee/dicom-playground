import { describe, expect, it } from 'vitest';
import {
  classifyTransferSyntax,
  detectTransferSyntaxUid,
  isSupportedTransferSyntax,
} from '../../src/lib/dicom/transferSyntax';

const SUPPORTED: Array<[string, string]> = [
  ['1.2.840.10008.1.2', 'uncompressed'],
  ['1.2.840.10008.1.2.1', 'uncompressed'],
  ['1.2.840.10008.1.2.2', 'uncompressed'],
  ['1.2.840.10008.1.2.1.99', 'uncompressed'],
  ['1.2.840.10008.1.2.5', 'rle'],
  ['1.2.840.10008.1.2.4.50', 'jpeg'],
  ['1.2.840.10008.1.2.4.51', 'jpeg'],
  ['1.2.840.10008.1.2.4.57', 'jpeg-lossless'],
  ['1.2.840.10008.1.2.4.70', 'jpeg-lossless'],
  ['1.2.840.10008.1.2.4.80', 'jpeg-ls'],
  ['1.2.840.10008.1.2.4.81', 'jpeg-ls'],
  ['1.2.840.10008.1.2.4.90', 'jpeg2000'],
  ['1.2.840.10008.1.2.4.91', 'jpeg2000'],
];

const UNSUPPORTED: Array<[string, string]> = [
  ['1.2.840.10008.1.2.4.92', 'jpeg2000-multicomponent'],
  ['1.2.840.10008.1.2.4.93', 'jpeg2000-multicomponent'],
  ['1.2.840.10008.1.2.4.94', 'jpip'],
  ['1.2.840.10008.1.2.4.95', 'jpip'],
  ['1.2.840.10008.1.2.4.100', 'video'],
  ['1.2.840.10008.1.2.4.101', 'video'],
  ['1.2.840.10008.1.2.4.102', 'video'],
  ['1.2.840.10008.1.2.4.103', 'video'],
  ['1.2.840.10008.1.2.4.104', 'video'],
  ['1.2.840.10008.1.2.4.105', 'video'],
];

describe('classifyTransferSyntax', () => {
  it.each(SUPPORTED)('支援清單 %s → %s', (uid, category) => {
    const info = classifyTransferSyntax(uid);
    expect(info.status).toBe('supported');
    expect(info.category).toBe(category);
    expect(isSupportedTransferSyntax(uid)).toBe(true);
  });

  it.each(UNSUPPORTED)('不支援清單 %s → %s 並附原因', (uid, category) => {
    const info = classifyTransferSyntax(uid);
    expect(info.status).toBe('unsupported');
    expect(info.category).toBe(category);
    expect(info.codec).toBeNull();
    expect(info.reason).toBeTruthy();
    expect(isSupportedTransferSyntax(uid)).toBe(false);
  });

  it('HTJ2K 為 supported（Task 8 OpenJPH fixture 實測通過）', () => {
    for (const uid of ['1.2.840.10008.1.2.4.201', '1.2.840.10008.1.2.4.202']) {
      const info = classifyTransferSyntax(uid);
      expect(info.status).toBe('supported');
      expect(info.category).toBe('htj2k');
      expect(info.codec).toBe('htj2k');
      expect(isSupportedTransferSyntax(uid)).toBe(true);
    }
  });

  it('未知或缺少 UID 回傳 unsupported 並含 UID/原因', () => {
    const unknown = classifyTransferSyntax('1.2.3.4.5');
    expect(unknown.status).toBe('unsupported');
    expect(unknown.reason).toContain('1.2.3.4.5');

    const missing = classifyTransferSyntax(null);
    expect(missing.status).toBe('unsupported');
    expect(missing.uid).toBeNull();
    expect(missing.reason).toContain('缺少');
  });
});

function textValue(text: string, pad: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length % 2 === 0) return bytes;
  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = pad.charCodeAt(0);
  return padded;
}

function element(group: number, elem: number, vr: string, value: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + value.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, elem, true);
  out[4] = vr.charCodeAt(0);
  out[5] = vr.charCodeAt(1);
  view.setUint16(6, value.length, true);
  out.set(value, 8);
  return out;
}

function dicomWithMeta(tsUid: string): Uint8Array {
  const rest = Buffer.concat([
    element(0x0002, 0x0002, 'UI', textValue('1.2.840.10008.5.1.4.1.1.2', '\0')),
    element(0x0002, 0x0010, 'UI', textValue(tsUid, '\0')),
  ]);
  const groupLength = new Uint8Array(4);
  new DataView(groupLength.buffer).setUint32(0, rest.length, true);
  const meta = Buffer.concat([element(0x0002, 0x0000, 'UL', groupLength), rest]);

  const head = new Uint8Array(132);
  head[128] = 0x44; // D
  head[129] = 0x49; // I
  head[130] = 0x43; // C
  head[131] = 0x4d; // M
  return Buffer.concat([head, meta]);
}

describe('detectTransferSyntaxUid', () => {
  it('從 meta header 取出 TransferSyntaxUID', () => {
    expect(detectTransferSyntaxUid(dicomWithMeta('1.2.840.10008.1.2.4.90'))).toBe(
      '1.2.840.10008.1.2.4.90',
    );
    expect(detectTransferSyntaxUid(dicomWithMeta('1.2.840.10008.1.2'))).toBe('1.2.840.10008.1.2');
  });

  it('非 Part 10 與截斷輸入回傳 null', () => {
    expect(detectTransferSyntaxUid(new TextEncoder().encode('not dicom at all'))).toBeNull();
    expect(detectTransferSyntaxUid(new Uint8Array(10))).toBeNull();
    expect(detectTransferSyntaxUid(dicomWithMeta('1.2.3').subarray(0, 140))).toBeNull();
  });
});
