// Faker 產生核心：移植 dicom-faker 的 InstanceGenerator 語意到瀏覽器版。
// - SOP：MultiFrameTrueColorSecondaryCaptureImageStorage、JPEG Baseline 8-bit
// - 一個 Instance = 一次 buildInstanceBytes（frames 為該 instance 的幀陣列）
// - Patient/Study/Series 歸屬由 generateFakerInstances 的迴圈保證（同 series 共用 UID）

import { data } from 'dcmjs';
import { zipSync } from 'fflate';
import type { EncodedFrame } from './encode';

export const MULTIFRAME_SC_SOP_CLASS_UID = '1.2.840.10008.5.1.4.1.1.77.1.1.1';
export const JPEG_BASELINE_TS_UID = '1.2.840.10008.1.2.4.50';

export function generateUid(): string {
  const uuid = globalThis.crypto.randomUUID().replaceAll('-', '');
  const decimal = BigInt(`0x${uuid}`).toString(10);
  return `2.25.${decimal}`;
}

export function formatDicomDateTime(date: Date): { date: string; time: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`,
    time: `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
  };
}

export interface InstanceContext {
  patientId: string;
  patientName: string;
  studyInstanceUid: string;
  studyId: string;
  seriesInstanceUid: string;
  seriesNumber: number;
  instanceNumber: number;
  sopInstanceUid: string;
  now: Date;
}

function toEvenLength(bytes: Uint8Array): ArrayBuffer {
  if (bytes.length % 2 === 0) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  return padded.buffer as ArrayBuffer;
}

/** 組一個 Instance 的 DICOM bytes（純寫檔，不含像素來源決策）。 */
export function buildInstanceBytes(context: InstanceContext, frames: EncodedFrame[]): Uint8Array {
  if (frames.length === 0) {
    throw new Error('至少需要一幀影像');
  }
  const { rows, columns } = frames[0];
  for (const frame of frames) {
    if (frame.rows !== rows || frame.columns !== columns) {
      throw new Error(
        `同一 Instance 的幀尺寸不一致：${columns}x${rows} vs ${frame.columns}x${frame.rows}`,
      );
    }
  }

  const { date, time } = formatDicomDateTime(context.now);
  const dataset: Record<string, unknown> = {
    _vrMap: { PixelData: 'OB' },
    _meta: {
      _vrMap: {},
      FileMetaInformationVersion: new Uint8Array([0, 1]).buffer,
      MediaStorageSOPClassUID: MULTIFRAME_SC_SOP_CLASS_UID,
      MediaStorageSOPInstanceUID: context.sopInstanceUid,
      TransferSyntaxUID: JPEG_BASELINE_TS_UID,
      ImplementationClassUID: '1.3.6.1.4.1.30071.8',
    },
    // 模擬病患/檢查/系列（明確標示為假資料）
    PatientID: context.patientId,
    PatientName: context.patientName,
    PatientBirthDate: '19800101',
    PatientSex: 'O',
    StudyInstanceUID: context.studyInstanceUid,
    StudyDate: date,
    StudyTime: time,
    StudyID: context.studyId,
    AccessionNumber: context.studyId,
    ReferringPhysicianName: '',
    Modality: 'CT',
    SeriesInstanceUID: context.seriesInstanceUid,
    SeriesNumber: String(context.seriesNumber),
    Manufacturer: 'DICOM PLAYGROUND',
    ManufacturerModelName: 'DICOM PLAYGROUND FAKER',
    DeviceSerialNumber: 'FAKE01',
    SoftwareVersions: '1.0',
    ConversionType: 'SYN',
    InstanceNumber: String(context.instanceNumber),
    AcquisitionDateTime: `${date}${time}`,
    ContentDate: date,
    ContentTime: time,
    BurnedInAnnotation: 'NO',
    SamplesPerPixel: 3,
    PhotometricInterpretation: 'YBR_FULL_422',
    PlanarConfiguration: 0,
    NumberOfFrames: String(frames.length),
    Rows: rows,
    Columns: columns,
    BitsAllocated: 8,
    BitsStored: 8,
    HighBit: 7,
    PixelRepresentation: 0,
    PixelData: frames.map((frame) => toEvenLength(frame.jpeg)),
    FrameIncrementPointer: '00181063',
    FrameTime: frames.length === 1 ? '0' : '100',
    FrameDelay: '0.0',
    SOPClassUID: MULTIFRAME_SC_SOP_CLASS_UID,
    SOPInstanceUID: context.sopInstanceUid,
    SpecificCharacterSet: 'ISO_IR 100',
  };

  const { DicomMetaDictionary, DicomDict } = data;
  const denaturalizedMeta = DicomMetaDictionary.denaturalizeDataset(
    dataset._meta as Record<string, unknown>,
  );
  const dicomDict = new DicomDict(denaturalizedMeta);
  dicomDict.dict = DicomMetaDictionary.denaturalizeDataset(dataset);
  const written = dicomDict.write({ fragmentMultiframe: false }) as unknown;
  // dcmjs write() 在部分環境回傳 ArrayBuffer，統一正規化為 Uint8Array（fflate 等消費者需要）
  return written instanceof Uint8Array ? written : new Uint8Array(written as ArrayBuffer);
}

export interface FakerStructure {
  patients: number;
  studiesPerPatient: number;
  seriesPerStudy: number;
  imagesPerSeries: number;
  framesPerImage: number;
}

export interface FrameRequest {
  patientIndex: number;
  studyIndex: number;
  seriesIndex: number;
  imageIndex: number;
  frameIndex: number;
}

export type FrameProvider = (request: FrameRequest) => Promise<EncodedFrame>;

export interface GeneratedInstance {
  studyInstanceUid: string;
  seriesInstanceUid: string;
  instanceNumber: number;
  sopInstanceUid: string;
  bytes: Uint8Array;
}

/**
 * 依結構產生所有 Instance。provider 依 (patient,study,series,image,frame) 索引供幀：
 * - 程序模式：每 instance 回 framesPerImage 幀
 * - 上傳模式：UI 以全 1 結構 + imagesPerSeries=圖片數、framesPerImage=1 呼叫，
 *   provider 依 imageIndex 回該圖（一圖一 Instance，index 順序即 InstanceNumber）
 */
export async function generateFakerInstances(
  structure: FakerStructure,
  provider: FrameProvider,
  now: Date = new Date(),
): Promise<GeneratedInstance[]> {
  const counts = [
    structure.patients,
    structure.studiesPerPatient,
    structure.seriesPerStudy,
    structure.imagesPerSeries,
    structure.framesPerImage,
  ];
  if (counts.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new Error('產生數量必須是至少 1 的整數');
  }

  const results: GeneratedInstance[] = [];
  for (let p = 0; p < structure.patients; p++) {
    for (let s = 0; s < structure.studiesPerPatient; s++) {
      const studyInstanceUid = generateUid();
      const studyId = `FAKE${String(p * structure.studiesPerPatient + s + 1).padStart(4, '0')}`;
      for (let se = 0; se < structure.seriesPerStudy; se++) {
        const seriesInstanceUid = generateUid();
        for (let i = 0; i < structure.imagesPerSeries; i++) {
          const frames: EncodedFrame[] = [];
          for (let f = 0; f < structure.framesPerImage; f++) {
            frames.push(
              await provider({
                patientIndex: p,
                studyIndex: s,
                seriesIndex: se,
                imageIndex: i,
                frameIndex: f,
              }),
            );
          }
          const sopInstanceUid = generateUid();
          const bytes = buildInstanceBytes(
            {
              patientId: `FAKE${String(p + 1).padStart(4, '0')}`,
              patientName: `FAKE^PATIENT${p + 1}`,
              studyInstanceUid,
              studyId,
              seriesInstanceUid,
              seriesNumber: se + 1,
              instanceNumber: i + 1,
              sopInstanceUid,
              now,
            },
            frames,
          );
          results.push({
            studyInstanceUid,
            seriesInstanceUid,
            instanceNumber: i + 1,
            sopInstanceUid,
            bytes,
          });
        }
      }
    }
  }
  return results;
}

/** zip 目錄沿用舊 CLI：StudyUID/SeriesUID/InstanceNumber.dcm */
export function buildFakerZip(instances: GeneratedInstance[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, Uint8Array> = {};
  for (const instance of instances) {
    const path = `${instance.studyInstanceUid}/${instance.seriesInstanceUid}/${instance.instanceNumber}.dcm`;
    files[path] = instance.bytes;
  }
  return zipSync(files, { level: 0 });
}
