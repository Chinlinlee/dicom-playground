import { describe, expect, it } from 'vitest';
import { DicomParseError, parseDicom, parseDicomFile } from '../../src/lib/dicom/parse';

function textValue(text: string, pad: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length % 2 === 0) return bytes;
  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = pad.charCodeAt(0);
  return padded;
}

function uint16Value(num: number): Uint8Array {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, num, true);
  return bytes;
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

interface BuildOptions {
  transferSyntaxUid?: string;
  modalities?: string;
  rows?: number;
  columns?: number;
  frames?: string;
}

function buildDicom(options: BuildOptions = {}): Uint8Array<ArrayBuffer> {
  const tsUid = options.transferSyntaxUid ?? '1.2.840.10008.1.2.1';
  const sopInstanceUid = '1.2.3.4.100.1';

  const metaRest = Buffer.concat([
    element(0x0002, 0x0002, 'UI', textValue('1.2.840.10008.5.1.4.1.1.2', '\0')),
    element(0x0002, 0x0003, 'UI', textValue(sopInstanceUid, '\0')),
    element(0x0002, 0x0010, 'UI', textValue(tsUid, '\0')),
  ]);
  const groupLength = new Uint8Array(4);
  new DataView(groupLength.buffer).setUint32(0, metaRest.length, true);
  const meta = Buffer.concat([element(0x0002, 0x0000, 'UL', groupLength), metaRest]);

  const datasetParts = [
    element(0x0008, 0x0018, 'UI', textValue(sopInstanceUid, '\0')),
    element(0x0008, 0x0060, 'CS', textValue(options.modalities ?? 'CT', ' ')),
    element(0x0010, 0x0020, 'LO', textValue('TEST001', ' ')),
    element(0x0020, 0x000d, 'UI', textValue('1.2.3.4.100', '\0')),
    element(0x0020, 0x000e, 'UI', textValue('1.2.3.4.100.1.1', '\0')),
    element(0x0028, 0x0010, 'US', uint16Value(options.rows ?? 2)),
    element(0x0028, 0x0011, 'US', uint16Value(options.columns ?? 3)),
  ];
  if (options.frames !== undefined) {
    datasetParts.push(element(0x0028, 0x0008, 'IS', textValue(options.frames, ' ')));
  }
  // dataset 元素須依 tag 順序：0028,0008 應在 0028,0010 前
  datasetParts.sort((a, b) => {
    const ga = a[0] | (a[1] << 8);
    const gb = b[0] | (b[1] << 8);
    if (ga !== gb) return ga - gb;
    return (a[2] | (a[3] << 8)) - (b[2] | (b[3] << 8));
  });

  const head = new Uint8Array(132);
  head[128] = 0x44;
  head[129] = 0x49;
  head[130] = 0x43;
  head[131] = 0x4d;
  return Buffer.concat([head, meta, ...datasetParts]);
}

describe('parseDicom', () => {
  it('解析基本資訊與關鍵 UID', () => {
    const summary = parseDicom(buildDicom({ frames: '5' }));
    expect(summary.transferSyntaxUid).toBe('1.2.840.10008.1.2.1');
    expect(summary.transferSyntax.status).toBe('supported');
    expect(summary.modality).toBe('CT');
    expect(summary.rows).toBe(2);
    expect(summary.columns).toBe(3);
    expect(summary.numberOfFrames).toBe(5);
    expect(summary.patientId).toBe('TEST001');
    expect(summary.studyInstanceUid).toBe('1.2.3.4.100');
    expect(summary.seriesInstanceUid).toBe('1.2.3.4.100.1.1');
    expect(summary.sopInstanceUid).toBe('1.2.3.4.100.1');
  });

  it('缺 NumberOfFrames 時幀數為 1', () => {
    const summary = parseDicom(buildDicom());
    expect(summary.numberOfFrames).toBe(1);
  });

  it('壓縮格式的 Transfer Syntax 分類正確（含 codec key）', () => {
    const summary = parseDicom(buildDicom({ transferSyntaxUid: '1.2.840.10008.1.2.4.50' }));
    expect(summary.transferSyntax.category).toBe('jpeg');
    expect(summary.transferSyntax.codec).toBe('jpeg');
  });

  it('無法解析時丟 DicomParseError 並含原因', () => {
    const garbage = new TextEncoder().encode('this is not a dicom file');
    expect(() => parseDicom(garbage)).toThrow(DicomParseError);
    expect(() => parseDicom(garbage)).toThrow(/無法解析 DICOM 檔案/);
  });

  it('parseDicomFile 從 Blob 解析', async () => {
    const file = new Blob([buildDicom({ modalities: 'MR' })]);
    const summary = await parseDicomFile(file);
    expect(summary.modality).toBe('MR');
  });
});
