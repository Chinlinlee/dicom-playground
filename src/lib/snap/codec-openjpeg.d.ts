// @cornerstonejs/codec-openjpeg 未附型別宣告，僅宣告預設匯出（Emscripten MODULARIZE 工廠），
// 實際形狀由 j2k.ts 執行期檢查 J2KEncoder 是否存在。
declare module '@cornerstonejs/codec-openjpeg' {
  const factory: unknown;
  export default factory;
}
