import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { EncodedFrame } from '../../src/lib/faker/encode';
import {
  buildFakerZip,
  buildInstanceBytes,
  generateFakerInstances,
  generateUid,
  type InstanceContext,
} from '../../src/lib/faker/generate';
import { makeNoisePixels, makeShapePixels } from '../../src/lib/faker/pixels';
import { parseDicom } from '../../src/lib/dicom/parse';

const FIXED_NOW = new Date(2026, 11, 12, 10, 30, 0);

function fakeFrame(rows = 2, columns = 3): EncodedFrame {
  // 最小 JPEG 起訖 bytes（測試只驗 DICOM 包裝，不驗 JPEG 內容）
  return { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), rows, columns };
}

function context(overrides: Partial<InstanceContext> = {}): InstanceContext {
  return {
    patientId: 'FAKE0001',
    patientName: 'FAKE^PATIENT1',
    studyInstanceUid: generateUid(),
    studyId: 'FAKE0001',
    seriesInstanceUid: generateUid(),
    seriesNumber: 1,
    instanceNumber: 1,
    sopInstanceUid: generateUid(),
    now: FIXED_NOW,
    ...overrides,
  };
}

describe('buildInstanceBytes', () => {
  it('產出可被解析回的 JPEG Baseline DICOM（標籤/幀數/UID）', () => {
    const ctx = context();
    const bytes = buildInstanceBytes(ctx, [fakeFrame(), fakeFrame()]);
    const summary = parseDicom(bytes);

    expect(summary.transferSyntaxUid).toBe('1.2.840.10008.1.2.4.50');
    expect(summary.transferSyntax.status).toBe('supported');
    expect(summary.modality).toBe('CT');
    expect(summary.numberOfFrames).toBe(2);
    expect(summary.rows).toBe(2);
    expect(summary.columns).toBe(3);
    expect(summary.patientId).toBe('FAKE0001');
    expect(summary.sopInstanceUid).toBe(ctx.sopInstanceUid);
    expect(summary.studyInstanceUid).toBe(ctx.studyInstanceUid);
    expect(summary.seriesInstanceUid).toBe(ctx.seriesInstanceUid);
  });

  it('幀尺寸不一致時丟明確錯誤', () => {
    expect(() =>
      buildInstanceBytes(context(), [fakeFrame(2, 3), fakeFrame(4, 3)]),
    ).toThrow(/尺寸不一致/);
  });

  it('無幀時丟明確錯誤', () => {
    expect(() => buildInstanceBytes(context(), [])).toThrow(/至少需要一幀影像/);
  });
});

describe('generateFakerInstances', () => {
  it('結構迴圈：同 series 共用 Study/Series UID、InstanceNumber 遞增', async () => {
    const provider = async () => fakeFrame();
    const instances = await generateFakerInstances(
      { patients: 2, studiesPerPatient: 1, seriesPerStudy: 1, imagesPerSeries: 2, framesPerImage: 3 },
      provider,
      FIXED_NOW,
    );

    expect(instances).toHaveLength(4);
    expect(instances[0].studyInstanceUid).toBe(instances[1].studyInstanceUid);
    expect(instances[0].seriesInstanceUid).toBe(instances[1].seriesInstanceUid);
    expect(instances[0].instanceNumber).toBe(1);
    expect(instances[1].instanceNumber).toBe(2);
    expect(instances[2].studyInstanceUid).not.toBe(instances[0].studyInstanceUid);
    for (const instance of instances) {
      expect(parseDicom(instance.bytes).numberOfFrames).toBe(3);
      expect(instance.sopInstanceUid).toBe(parseDicom(instance.bytes).sopInstanceUid);
    }
  });

  it('數量小於 1 時丟明確錯誤', async () => {
    await expect(
      generateFakerInstances(
        { patients: 0, studiesPerPatient: 1, seriesPerStudy: 1, imagesPerSeries: 1, framesPerImage: 1 },
        async () => fakeFrame(),
      ),
    ).rejects.toThrow(/至少 1/);
  });
});

describe('buildFakerZip', () => {
  it('目錄結構為 StudyUID/SeriesUID/InstanceNumber.dcm', async () => {
    const instances = await generateFakerInstances(
      { patients: 1, studiesPerPatient: 1, seriesPerStudy: 1, imagesPerSeries: 2, framesPerImage: 1 },
      async () => fakeFrame(),
      FIXED_NOW,
    );
    const unzipped = unzipSync(buildFakerZip(instances));
    const names = Object.keys(unzipped).sort();
    expect(names).toHaveLength(2);
    expect(names[0]).toBe(
      `${instances[0].studyInstanceUid}/${instances[0].seriesInstanceUid}/1.dcm`,
    );
    expect(names[1]).toBe(
      `${instances[1].studyInstanceUid}/${instances[1].seriesInstanceUid}/2.dcm`,
    );
    // zip 內檔案可被 parser 讀回
    expect(parseDicom(unzipped[names[0]]).patientId).toBe('FAKE0001');
  });
});

describe('pixels', () => {
  it('noise 同 seed 可重現、不同 seed 不同', () => {
    const a = makeNoisePixels(8, 8, 42);
    const b = makeNoisePixels(8, 8, 42);
    const c = makeNoisePixels(8, 8, 43);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it('shape pixels 有邊框白點與非單色內容', () => {
    const px = makeShapePixels(16, 16, 7);
    // 邊框像素為白色（隨機形狀可能覆寫少數邊框像素，故檢視任一邊框像素）
    let borderWhite = false;
    for (let x = 0; x < 16; x++) {
      const top = px[x * 4];
      const bottom = px[((15 * 16) + x) * 4];
      if (top === 255 || bottom === 255) borderWhite = true;
    }
    expect(borderWhite).toBe(true);
    const distinct = new Set<string>();
    for (let i = 0; i < px.length; i += 4) distinct.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
    expect(distinct.size).toBeGreaterThan(3);
  });
});

describe('generateUid', () => {
  it('符合 DICOM UID 字元與長度限制', () => {
    for (let i = 0; i < 20; i++) {
      const uid = generateUid();
      expect(uid).toMatch(/^[0-9.]+$/);
      expect(uid.length).toBeLessThanOrEqual(64);
      expect(uid.startsWith('2.25.')).toBe(true);
    }
  });
});
