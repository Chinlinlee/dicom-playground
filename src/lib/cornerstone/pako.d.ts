// pako 未附 TS 型別；僅宣告 dicom-parser deflated 路徑需要的 inflateRaw。
declare module 'pako' {
  export function inflateRaw(data: Uint8Array): Uint8Array;
  const pako: {
    inflateRaw(data: Uint8Array): Uint8Array;
    deflateRaw(data: Uint8Array): Uint8Array;
  };
  export default pako;
}
