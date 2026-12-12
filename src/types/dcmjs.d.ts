declare module 'dcmjs' {
  export interface DicomElement {
    // dcmjs 1.x 實際形狀：{ vr, Value: [...] }；保留 value 相容舊版
    Value?: unknown;
    value?: unknown;
    vr?: string;
  }

  export interface DicomDictResult {
    dict: Record<string, DicomElement>;
    metaDict?: Record<string, DicomElement>;
  }

  export class DicomDict {
    constructor(meta: Record<string, DicomElement>);
    dict: Record<string, DicomElement>;
    write(options?: { fragmentMultiframe?: boolean }): Uint8Array;
  }

  export const DicomMetaDictionary: {
    uid(): string;
    denaturalizeDataset(dataset: Record<string, unknown>): Record<string, DicomElement>;
  };

  export const data: {
    DicomMessage: {
      readFile(buffer: Uint8Array): DicomDictResult;
    };
    DicomDict: typeof DicomDict;
    DicomMetaDictionary: typeof DicomMetaDictionary;
  };
}
