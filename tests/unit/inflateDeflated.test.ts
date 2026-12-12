import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { inflateDeflatedPart10 } from '../../src/lib/dicom/inflateDeflated';
import { parseDicom } from '../../src/lib/dicom/parse';

describe('inflateDeflatedPart10', () => {
  it('deflated fixture 轉為 Explicit VR LE 且可被 parse', async () => {
    const bytes = await readFile('tests/fixtures/ct-deflated-explicit-vr-le.dcm');
    const out = await inflateDeflatedPart10(new Blob([bytes]));
    const summary = parseDicom(new Uint8Array(await out.arrayBuffer()));
    expect(summary.transferSyntaxUid).toBe('1.2.840.10008.1.2.1');
    expect(summary.rows).toBe(128);
    expect(summary.columns).toBe(128);
  });

  it('非 deflated 檔案原樣回傳相同 Blob', async () => {
    const bytes = await readFile('tests/fixtures/ct-uncompressed.dcm');
    const input = new Blob([bytes]);
    const out = await inflateDeflatedPart10(input);
    expect(out).toBe(input);
  });
});
