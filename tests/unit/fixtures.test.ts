import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDicom } from '../../src/lib/dicom/parse';

const EXPECTED: Array<{ file: string; uid: string; status: string; category: string }> = [
  { file: 'ct-uncompressed.dcm', uid: '1.2.840.10008.1.2.1', status: 'supported', category: 'uncompressed' },
  { file: 'ct-rle-lossless.dcm', uid: '1.2.840.10008.1.2.5', status: 'supported', category: 'rle' },
  { file: 'ct-jpeg-baseline.dcm', uid: '1.2.840.10008.1.2.4.50', status: 'supported', category: 'jpeg' },
  { file: 'ct-jpeg-extended.dcm', uid: '1.2.840.10008.1.2.4.51', status: 'supported', category: 'jpeg' },
  { file: 'ct-jpeg-lossless.dcm', uid: '1.2.840.10008.1.2.4.57', status: 'supported', category: 'jpeg-lossless' },
  { file: 'ct-jpegls-lossless.dcm', uid: '1.2.840.10008.1.2.4.80', status: 'supported', category: 'jpeg-ls' },
  { file: 'ct-jpegls-nearlossless.dcm', uid: '1.2.840.10008.1.2.4.81', status: 'supported', category: 'jpeg-ls' },
  { file: 'ct-jpeg2000-lossless.dcm', uid: '1.2.840.10008.1.2.4.90', status: 'supported', category: 'jpeg2000' },
  { file: 'ct-jpeg2000-lossy.dcm', uid: '1.2.840.10008.1.2.4.91', status: 'supported', category: 'jpeg2000' },
  { file: 'ct-htj2k-lossless.dcm', uid: '1.2.840.10008.1.2.4.201', status: 'supported', category: 'htj2k' },
  { file: 'ct-htj2k-lossy.dcm', uid: '1.2.840.10008.1.2.4.202', status: 'supported', category: 'htj2k' },
  { file: 'ct-mpeg2-negative.dcm', uid: '1.2.840.10008.1.2.4.100', status: 'unsupported', category: 'video' },
];

describe('tests/fixtures 影像分類（Task 5 產出）', () => {
  it.each(EXPECTED)('$file → $uid/$status', ({ file, uid, status, category }) => {
    const bytes = readFileSync(join(process.cwd(), 'tests/fixtures', file));
    const summary = parseDicom(bytes);
    expect(summary.transferSyntaxUid).toBe(uid);
    expect(summary.transferSyntax.status).toBe(status);
    expect(summary.transferSyntax.category).toBe(category);
    expect(summary.modality).not.toBeNull();
  });

  it('ct-multiframe-3.dcm 解析幀數為 3', () => {
    const bytes = readFileSync(join(process.cwd(), 'tests/fixtures/ct-multiframe-3.dcm'));
    const summary = parseDicom(bytes);
    expect(summary.numberOfFrames).toBe(3);
    expect(summary.transferSyntaxUid).toBe('1.2.840.10008.1.2.1');
  });

  it('全部 fixture 已去識別化（無原始 PatientName/固定 PatientID）', () => {
    for (const { file } of EXPECTED) {
      const bytes = readFileSync(join(process.cwd(), 'tests/fixtures', file));
      expect(bytes.includes(Buffer.from('CompressedSamples')), file).toBe(false);
      expect(parseDicom(bytes).patientId, file).toBe('FIXTURE0001');
    }
  });
});
