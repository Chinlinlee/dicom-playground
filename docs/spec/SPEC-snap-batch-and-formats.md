# Spec Delta: Snap 批次轉檔與多格式匯出

Status: implemented（2026-12-12 實作完成；追蹤 issue #23 [Checkpoint Delta]，子任務 #24–#29。J2K spike 結論 GO：採用既有 `@cornerstonejs/codec-openjpeg` 全量建置的 encoder 以 wasm2js 動態載入整合，瀏覽器 Worker 載入已由 e2e 實證）
模組：`snap`（見 `docs/spec/capability-map.md`；依賴 `viewer` 的畫面/`dicom-core` 解析，不直接改其邊界）
上位規格：`docs/spec/SPEC-dicom-playground.md`（V1，approved）——未提及處一律繼承該 spec 的 Tech Stack、Commands、Code Style、Testing Strategy 與 Boundaries

## Assumptions（有誤請在核准時直接糾正）

1. 批次的一次執行共用同一種輸出格式與同一張 JPEG 品質滑桿值，不支援逐檔不同格式（舊 `dicom-snap` 的 per-file 格式不在移植範圍）
2. JPEG 品質滑桿範圍 10–100，預設 95；PNG 與 J2K（若實作）固定無損，J2K 不提供 lossy 參數
3. 批次輸出為單一 zip 單次下載，zip 內扁平命名：序號前綴＋既有安全檔名規則（`0001-dicom-snap-<UID 末 8 碼>-frame<N>.<ext>`），不保留原資料夾路徑、不放任何病人欄位；副檔名 JPEG 用 `.jpg`
4. J2K 輸出定義為 JPEG 2000 Part 1 lossless codestream（`.j2k`），與舊 `dicom-snap` 的 `opj_compress` 產出等價；HTJ2K 編碼不在本 delta 內（產出相容性較窄）
5. 資料夾攝入：拖放目錄遞迴讀取＋`webkitdirectory` 資料夾選取為主，多檔選取為後備；資料夾內的非 DICOM 檔案逐項標記錯誤並跳過，不中斷整批
6. 批次只在 Snap 頁執行，不做跨頁持久化佇列；切頁即取消（見 New Behavior §4 隔離）

## Objective

把 `dicom-snap` 的 DICOM 轉圖能力移植到 playground 的 `snap` 模組，做成個人偶爾 QA 用的「DICOM to image 瑞士刀」：單檔挑幀預覽匯出保留現行流程，新增資料夾批次（逐檔 × 全部幀，可選只轉首幀）與 JPEG 輸出；J2K 為有它更好的出口，以 encoder spike 通過為實作前提。動機：`dicom-snap` 已無實際架站，目標是在刪除舊專案前讓轉圖能力留存在現行站。

## Current Behavior

- `[snap]` 單檔流程：選定一幀、套用手拉窗寬窗位後匯出單一 PNG，匯出前預覽、全黑/全白警告、檔名只含 SOP Instance UID 末 8 碼與幀序（`src/components/Snap.tsx`、`src/lib/cornerstone/export.ts`、`tests/e2e/snap.spec.ts`）
- 用戶端一次只持有一份目前檔案（`fileStore` 的 IndexedDB `current` 記錄），Viewer/Tags/Snap 頁面級隔離、僅刻意共用該檔案
- 瀏覽器端 codec 全為解碼用途（`@cornerstonejs/codec-openjpeg` 等只提供 decode WASM），站內無任何影像 encoder（Faker 的 JPEG Baseline 編碼是產出 DICOM 封裝，不產出獨立影像檔）
- 舊 `dicom-snap` 的首幀限制（伺服器 `dcm2image(frameNumber=0)` 寫死）在 playground 單檔路徑上已不存在：`getCurrentFrame` 讀 viewport 實際幀 index，任意幀可匯出

## New Behavior

### 1. 單檔預覽匯出（保留並擴充格式）

- 格式選擇：PNG / JPEG（品質滑桿，見 Assumptions 2）/ J2K（spike 通過才出現，未通過不顯示假按鈕）
- 沿用現行語意：任意幀、套用手拉窗寬窗位的預覽像素、匯出前預覽確認、下載前全黑/全白警告、不含敏感欄位的檔名

### 2. 資料夾批次匯出（新增）

- 攝入：多選檔案、資料夾選取、拖放檔案或目錄（遞迴），去重沿用舊站規則（檔名＋大小）
- 幀範圍：每檔全部幀為預設；選項「只轉首幀」
- 窗寬窗位基準：批次逐檔、逐幀使用該 DICOM 自身的 Window Center/Width tag（無 tag 時沿用現行 rasterize 的 min/max 對映後備），不套用單檔預覽時手拉的值；單檔路徑維持手拉優先（Current Behavior 不變）
- transfer syntax：逐檔判定；不支援格式（如 MPEG）該檔標記錯誤（含 UID 與原因）並繼續其餘檔案；非 DICOM 檔案同樣逐項標記跳過
- 執行模型：單一 viewer 循序解碼（`setFile → 逐幀 getCurrentFrame → rasterize → encode`）；每檔結束清除 Cornerstone cache 並 revoke object URL；編碼（JPEG/PNG/J2K）在 Web Worker 執行，主執行緒只更新進度；檔與檔之間讓出主執行緒，進度可取消（cancel token）
- 輸出：單一格式批次結束後打包 zip 單次下載（檔名規則見 Assumptions 3）

### 3. J2K 輸出（條件式，spike 閘門）

- 實作前先做 encoder spike：取得 OpenJPEG Part 1 encoder 的 WASM 建置（自編或引入套件，須依 AGENTS.md 先開 issue 確認來源、授權與體積），Worker 載入、lazily 只在選 J2K 時載入
- Spike 通過條件：輸入既有 rasterize 的 RGBA，產出 `.j2k` 以無損設定編碼，解碼回放後逐像素與輸入一致（roundtrip 驗證）
- 未通過條件：本 delta 只交付 PNG/JPEG，J2K 選項不出現，不留 placeholder

### 4. 頁面隔離（新增行為的邊界）

- 批次佇列與結果只存 Snap 元件記憶體，不寫 `fileStore`/IndexedDB、不發 `CURRENT_FILE_EVENT`；`snap`／`tag-inspector`／`viewer` 的頁面級隔離與既有單檔共用規則不變
- Snap 元件卸載（切頁）時：cancel token 生效、終止 encode Worker、`destroy()` viewer；不做背景續跑、不做跨頁恢復
- 其他分頁不受批次檔案狀態影響（批次不寫入任何共用儲存）

## Success Criteria

- [snap] 單檔：任選幀匯出 PNG/JPEG，預覽像素與 Viewer 畫面一致（套用手拉窗寬窗位）、非全黑/全白、檔名不含病人姓名等敏感欄位；JPEG 品質滑桿調整後輸出位元組確實改變
- [snap] 批次：以含多幀 fixture 的資料夾（多檔複本）執行「全部幀」，zip 內項目數 = 檔案數 × 各檔幀數，檔名互不衝突且不含敏感欄位；切換「只轉首幀」後項目數 = 檔案數
- [snap] 批次窗寬窗位：fixture 影像以其自身 Window tag 匯出後像素非全黑/全白，且與單檔手拉流程互不污染（批次後回單檔預覽，手拉值仍為預覽當下值）
- [snap] 錯誤隔離：批次混入 MPEG fixture 與非 DICOM 檔案時，該兩項標記錯誤並顯示原因，其餘檔案照常完成；取消按鈕可在完成前中止且不產出殘缺 zip 下載
- [snap] 隔離：批次執行與完成後，`fileStore` 的目前檔案及 Viewer/Tags 頁的檔案狀態不變；批次中切頁後回 Snap 頁，佇列已取消且無背景 Worker 存活
- [snap] J2K（僅 spike 通過時）：批次/單檔產出的 `.j2k` 首兩 bytes 為 `0xFF4F`（SOI），解碼回放與輸入 RGBA 逐像素一致
- [snap] 既有驗證不退化：`pnpm run check`、`pnpm run lint`、`pnpm run test`、`pnpm run build`、`pnpm run test:e2e` 全綠；`pnpm run build` 產物中 J2K encoder WASM（若有）以固定路徑同源靜態載入，不引入 GoatCounter 以外的遠端請求

## Boundaries（僅 delta，餘繼承上位規格）

- Always: 批次與單檔同規格不變——檔案只在瀏覽器處理、不上傳；不支援格式顯示 UID 與原因；encoder WASM 與 codec 同樣 lazily 載入，禁止全載；檔名不含敏感欄位
- Ask first: 引入 J2K encoder 套件/自編 WASM 建置（種類、來源、授權、體積須先開 GitHub issue 討論，依 AGENTS.md）；更動 zip 命名規則或檔案攝入行為；調整 JPEG 品質滑桿的預設值與範圍
- Never: 把舊 `dicom-snap` 的 tRPC/S3/SQLite/結果 URL/到期刪除架構搬進新站；宣稱未經 roundtrip 驗證的 J2K 支援；以停用按鈕佔位未實作的格式；批次寫入 `fileStore` 或發出跨頁檔案變更事件

## Out of Scope (Deferred)

- 伺服器端轉碼、S3 代管、結果 URL、到期自動刪除、Docker 轉檔服務：與上位規格「檔案不離開瀏覽器」衝突，不移植
- BMP / raw 輸出：舊 `dicom-snap` 型別有定義但轉換未實作（死碼），不移植
- J2K lossy 編碼與參數控制：本 delta 只定義無損 Part 1；lossy 需求另案評估
- 逐檔不同輸出格式、跨頁持久化佇列、中斷續跑、平行多 viewer 解碼加速：偶爾使用的 QA 工具不需要，效能不足再議
- 影像註解/量測疊加匯出、影片（MP4/cine）匯出：匯出物定義為像素 rasterize 結果，不含 viewport 疊加層
- 文件宣稱同步（MDX 厚頁更新、capability-map 的 `snap` 職責改寫、上位 spec 的 `[snap]` Success Criteria 改寫）：屬實作完成後的收尾步驟，依 spec-driven 慣例於 delta implemented 時一併回寫，核准本 delta 時不先行改寫

## Open Questions

1. JPEG 預設品質 95、滑桿範圍 10–100 是否合用（Assumptions 2 的暫定值）
2. 批次 zip 的記憶體策略：串流寫出（結果不全數囤記憶體）vs 全部 blob 先存記憶體再 `zipSync`——Plan 階段依 `fflate` API 實測決定；若走記憶體版，是否加檔案數/總量警告門檻
3. 批次檔名序號前綴的位數（暫定 4 碼，超過 9999 檔的資料夾如何呈現）與 `.jpg` 副檔名是否接受
4. J2K encoder 的取得路線：自編 OpenJPEG WASM vs 引入現成 encode 套件——spike 階段先驗證可行性與授權，再回來核准實作方式
