# Task List: dicom-playground — V1

Source spec: `docs/spec/SPEC-dicom-playground.md`
Plan: `tasks/plan.md`

## Task 1: Scaffold 與工具鏈

**Description:** 以 pnpm 建立 Astro + TypeScript + Tailwind 專案骨架，設定 Vitest 與 Playwright，建立 spec 規定的全部 npm scripts。

**Acceptance criteria:**
- [ ] `pnpm install` 可重現安裝，lockfile 進版控
- [ ] `dev`、`build`、`preview`、`check`、`lint`、`test`、`test:e2e` scripts 齊全且可執行（test/e2e 至少 skeleton 通過）
- [ ] `.gitignore` 涵蓋 node_modules、dist、Playwright 產物，本 repo 已初始化 git 後 PRD 仍被忽略

**Verification:**
- [ ] Tests pass: `pnpm run test`
- [ ] Build succeeds: `pnpm run build`
- [ ] Manual check: `pnpm run dev` 可開啟首頁且無型別錯誤

**Dependencies:** None

**Files likely touched:**
- `package.json`、`pnpm-lock.yaml`、`astro.config.mjs`、`tsconfig.json`
- `vitest.config.*`、`playwright.config.*`、`.gitignore`

**Estimated scope:** L（5–8 檔，scaffold 例外）

## Task 2: site-shell 五路由與 thick page 版型

**Description:** 建立 `/`、`/viewer`、`/tags`、`/faker`、`/snap` 五條路由與 ThickPageLayout（順序：H1→免責聲明→工具區→說明/FAQ→相關工具），每頁 MDX 厚頁內容、獨立 title/description/OG/JSON-LD、sitemap、robots，`/en` i18n 結構預留但不建空殼頁。工具區此階段先放 React island 佔位（client:only）。

**Acceptance criteria:**
- [ ] 五頁 build 產出各自獨立靜態 HTML，無 JS 讀取含 H1、說明、FAQ、JSON-LD
- [ ] 免責/隱私一行小字固定出現在工具區正上方；FAQ 在靜態 HTML 中可讀（accordion 內容在 DOM）
- [ ] sitemap.xml、robots.txt 存在且五頁皆在 sitemap；canonical 指向 `dicom-playground.chin0.com`

**Verification:**
- [ ] Build succeeds: `pnpm run build`
- [ ] SSG 斷言：以無 JS 方式 grep 五頁 HTML 含各自 H1 與 FAQ（腳本或手工）
- [ ] Manual check: dev 模式逐頁捲動版型順序正確

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/index.astro`、`src/pages/viewer.astro`、`src/pages/tags.astro`
- `src/layouts/ThickPageLayout.astro`、`src/content/tools/*.mdx`

**Estimated scope:** M（3–5 檔群，每頁內容為一檔）

## Task 3: dicom-core 解析與 transfer syntax 判定

**Description:** 檔案攝入（拖放/選取 File 物件）、dcmjs 解析 metadata、transfer syntax 偵測與 §4 支援判定表、單一共用狀態模型（目前檔案、解析結果、錯誤資訊）。不渲染影像、不寫檔。

**Acceptance criteria:**
- [ ] Unit tests 涵蓋 §4 支援與不支援清單每一項（含 MPEG/JPIP 判定與 Part 2 Multicomponent 未確證狀態）
- [ ] 無法解析的檔案回傳明確錯誤（含可取得的失敗原因），不丟未處理例外到 UI
- [ ] 解析結果提供欄位供 Viewer/Tags/Snap 共用：尺寸、幀數、modality、TransferSyntax UID 與關鍵 UID

**Verification:**
- [ ] Tests pass: `pnpm run test`（tests/unit dicom-core）
- [ ] Manual check: 以任一 .dcm 驗證偵測結果與標籤一致

**Dependencies:** Task 1

**Files likely touched:**
- `src/lib/dicom/parse.ts`、`src/lib/dicom/transferSyntax.ts`
- `tests/unit/transferSyntax.test.ts`、`tests/unit/parse.test.ts`

**Estimated scope:** M

## Task 4: IndexedDB 檔案沿用與共用上傳元件

**Description:** 以 IndexedDB 存目前 File（Blob＋檔名），工具頁載入時自動讀取，提供更換/清除入口；儲存不可用或配額不足時退回該頁重新選檔的可恢復狀態（Q3）。

**Acceptance criteria:**
- [ ] 在任一工具頁拖入檔案後，跳轉另一工具頁仍可讀到同一檔案
- [ ] 清除後各頁回到未選檔狀態，不留假性可用畫面
- [ ] 模擬儲存失敗（停用 IndexedDB）時 UI 顯示重新選檔提示且操作可繼續

**Verification:**
- [ ] Tests pass: `pnpm run test`（store 單元測試）
- [ ] Manual check: Viewer→Tags→Snap 三頁連續沿用同一檔案

**Dependencies:** Task 3

**Files likely touched:**
- `src/lib/dicom/fileStore.ts`、`src/components/FilePicker.tsx`
- `tests/unit/fileStore.test.ts`

**Estimated scope:** M

## Checkpoint A（Tasks 1–4）

- [ ] 全部 tests pass、`pnpm run build` 成功
- [ ] 五頁無 JS HTML 斷言通過，工具佔位無 SSR 錯誤
- [ ] 核心檔案沿用流程手工跑通，人工審核後進 Phase B

## Task 5: 測試影像管線

**Description:** 選定單一去識別化基底影像，本機轉檔產生各 transfer syntax 變體與 MPEG 負面 fixture；每份來源、授權、工具與參數登記 `docs/test-fixtures.md`（Q2）。

**Acceptance criteria:**
- [ ] `docs/test-fixtures.md` 每列填齊：檔名、TS、基底來源、授權、轉檔工具與參數、驗證結果
- [ ] 產出至少：uncompressed、JPEG、JPEG 2000、JPEG-LS、RLE 各一份，MPEG 一份（負面）
- [ ] 所有 fixture 可被 Task 3 的判定邏輯正確分類

**Verification:**
- [ ] Tests pass: `pnpm run test`（fixture 分類斷言）
- [ ] Manual check: 逐份以第三方工具（如 dcmtk dump）核對 TransferSyntaxUID 與登記一致

**Dependencies:** Task 3

**Files likely touched:**
- `tests/fixtures/`（產生腳本或產出檔）、`docs/test-fixtures.md`

**Estimated scope:** M

## Task 6: Viewer 垂直切片

**Description:** Cornerstone3D 初始化（client-only、動態 import），載入 uncompressed 範例/上傳檔顯示影像，基本窗寬窗位與縮放，拖放區串接 Task 4。

**Acceptance criteria:**
- [ ] 範例影像進頁可直接顯示（無檔案時有範例入口）
- [ ] 窗寬窗位可調、影像可縮放，操作後畫面即時更新
- [ ] SSG 建置不在 server 執行 Cornerstone（build 無 window 錯誤）

**Verification:**
- [ ] Build succeeds: `pnpm run build`
- [ ] E2E skeleton: `pnpm run test:e2e` 跑通 Viewer 開範例流程
- [ ] Manual check: 拖入自己的 uncompressed .dcm 可顯示

**Dependencies:** Tasks 2、4

**Files likely touched:**
- `src/lib/cornerstone/init.ts`、`src/components/Viewer.tsx`
- `tests/e2e/viewer.spec.ts`

**Estimated scope:** M

## Task 7: Viewer 完整化與格式矩陣

**Description:** 多幀切換、依 transfer syntax lazily 載入對應 codec（含 12-bit JPEG、JPEG Lossless）、不支援格式的明確訊息（原因＋UID）、§4 格式矩陣 e2e 與首次載入時間記錄。

**Acceptance criteria:**
- [ ] §4 宣稱支援格式逐份 fixture 顯示正常並可調窗寬窗位；MPEG fixture 顯示不支援訊息
- [ ] 每檔案只載入命中格式的 codec（網路請求可觀察），落地頁零 WASM 參照
- [ ] 首次解碼延遲有紀錄（至少量測並寫入驗證結果），支援「10 秒內看到影像」或如實回報缺口

**Verification:**
- [ ] Tests pass: `pnpm run test:e2e`（Viewer 格式矩陣）
- [ ] Manual check: 逐格式開檔與不支援訊息目視確認

**Dependencies:** Tasks 5、6

**Files likely touched:**
- `src/lib/cornerstone/codecs.ts`、`src/components/Viewer.tsx`
- `tests/e2e/viewer-matrix.spec.ts`

**Estimated scope:** M

## Task 8: HTJ2K 與 COOP/COEP Spike

**Description:** 以同一基底用 OpenJPH encoder 產生 HTJ2K DICOM 實測 Cornerstone 解碼（Q5）；逐 codec 實測無 COOP/COEP 下解碼與 SIMD 路徑（Q8）。結論回寫 PRD §4、spec 與 `docs/test-fixtures.md`。

**Acceptance criteria:**
- [ ] HTJ2K 有明確結論：通過→宣稱支援並附 fixture；未通過→列入不支援清單並記載原因
- [ ] COOP/COEP 有明確結論：維持不設標頭，或證據顯示需要時改 credentialless 並記理由
- [ ] 結論同步寫回 `docs/dicom-playground-PRD.md` §4、`docs/spec/SPEC-dicom-playground.md`、`docs/test-fixtures.md`

**Verification:**
- [ ] Manual check: HTJ2K fixture 在 Viewer 實際解碼畫面（或失敗訊息）有截圖/紀錄佐證
- [ ] Build succeeds: `pnpm run build`（標頭決策若需改伺服器設定，一併驗證）

**Dependencies:** Task 7

**Files likely touched:**
- `docs/test-fixtures.md`、`docs/dicom-playground-PRD.md`、`docs/spec/SPEC-dicom-playground.md`

**Estimated scope:** S（以驗證與文件為主）

## Checkpoint B（Tasks 5–8）

- [ ] 格式矩陣每項有 fixture 佐證，未實測格式未對外宣稱
- [ ] HTJ2K/標頭結論已回寫文件，人工審核後進 Phase C

## Task 9: Tag Inspector

**Description:** 以 Task 3 解析結果與 Task 4 沿用檔案渲染全部 tag 列表（group/element/VR/值），搜尋、複製，關鍵欄位與 Transfer Syntax UID 突出，compressed 類型明確標示。

**Acceptance criteria:**
- [ ] 搜尋可依 group/element/值過濾，複製功能可用
- [ ] Patient/Study/Series/Instance UID、Modality、Transfer Syntax UID 一眼可見，compressed 格式標示類型
- [ ] 無檔案/解析失敗時顯示可恢復的空狀態，不顯示假資料

**Verification:**
- [ ] Tests pass: `pnpm run test:e2e`（Tags 關鍵字流程）
- [ ] Manual check: 以 JPEG 壓縮範例驗證 TS 標示正確

**Dependencies:** Tasks 3、4

**Files likely touched:**
- `src/components/TagInspector.tsx`、`src/pages/tags.astro`
- `tests/e2e/tags.spec.ts`

**Estimated scope:** M

## Task 10: Snap

**Description:** 從 Cornerstone viewport 當前幀（含窗寬窗位狀態）匯出 PNG，匯出前預覽，檢查非全黑/全白，檔名只含非敏感識別資訊。

**Acceptance criteria:**
- [ ] 匯出 PNG 畫面與 Viewer 當前幀及窗寬窗位一致
- [ ] 全黑/全白結果有預覽警告，不靜默下載壞檔
- [ ] 檔名不含 PatientName 等敏感欄位（以 fixture 斷言）

**Verification:**
- [ ] Tests pass: `pnpm run test:e2e`（Snap 匯出流程與像素檢查）
- [ ] Manual check: 下載 PNG 目視比對 Viewer 畫面

**Dependencies:** Task 7

**Files likely touched:**
- `src/components/Snap.tsx`、`src/lib/cornerstone/export.ts`
- `tests/e2e/snap.spec.ts`

**Estimated scope:** M

## Task 11: Faker 產生核心

**Description:** 移植 dicom-faker 產生邏輯到瀏覽器：三種像素來源（程序圖形幀、程序隨機彩色、上傳圖片序列一圖一 Instance）、dcmjs 寫出 JPEG Baseline DICOM bytes、目錄結構與舊 CLI 一致。

**Acceptance criteria:**
- [ ] Unit tests：四層 UID 皆非空且 Study/Series 歸屬正確、TransferSyntaxUID 為 JPEG Baseline
- [ ] 上傳模式 index 順序即 InstanceNumber 順序，一圖一 Instance，尺寸各自取自圖檔
- [ ] 不連外（無 picsum 或任何遠端請求），產出標示為模擬資料

**Verification:**
- [ ] Tests pass: `pnpm run test`（faker unit）
- [ ] Manual check: 產出檔以 Task 3 解析成功再丟回 Viewer 可開

**Dependencies:** Task 3

**Files likely touched:**
- `src/lib/faker/generate.ts`、`src/lib/faker/pixelSources.ts`
- `tests/unit/faker.test.ts`

**Estimated scope:** M

## Task 12: Faker UI 與 zip 下載

**Description:** 表單（病患/檢查/系列/影像/幀數）、三種像素來源切換、上傳圖片拖曳排序、產生後 zip 單一下載並可直接丟回 Viewer。

**Acceptance criteria:**
- [ ] 預設值（1/1/1/1/1）一鍵產生並下載 zip，解壓後目錄結構正確
- [ ] 重新排序縮圖後產出的 InstanceNumber 順序跟著改變
- [ ] 下載產出拖回 Viewer 可顯示（閉環）

**Verification:**
- [ ] Tests pass: `pnpm run test:e2e`（Faker 產生→下載→Viewer）
- [ ] Manual check: 三種像素來源各產生一次並開檔確認

**Dependencies:** Task 11（產生後開檔驗證需 Task 7）

**Files likely touched:**
- `src/components/Faker.tsx`、`src/pages/faker.astro`
- `tests/e2e/faker.spec.ts`

**Estimated scope:** M

## Checkpoint C（Tasks 9–12）

- [ ] 四工具各自 e2e 流程通過，Viewer/Tags/Snap 跨頁沿用流暢
- [ ] 人工審核後進 Phase D

## Task 13: k3s 部署與 GoatCounter

**Description:** `dist/` 以 nginx/Caddy 靜態容器部署於 VPS k3s（`dicom-playground.chin0.com`，canonical 與 MIME type 正確）；GoatCounter 單容器同 VPS 部署，工具頁接線只送頁面/工具/transfer syntax 類別事件（Q7）。

**Acceptance criteria:**
- [ ] 五條路由在正式網域可存取，WASM 資產 MIME 與快取標頭正確，無 COOP/COEP 依 Task 8 結論
- [ ] GoatCounter 儀表板能看到頁面/工具事件；檢查網路請求確認無檔名或標籤值送出
- [ ] 部署設定（manifest 與說明）進版控，重新部署步驟可重現

**Verification:**
- [ ] Manual check: 正式網域以無 JS 讀取五頁 HTML；逐工具開範例檔實測
- [ ] Build succeeds: `pnpm run build` 後部署產物與本地 preview 一致

**Dependencies:** Tasks 2、7（可與 Phase C 平行準備，正式接線在工具完成後）

**Files likely touched:**
- `deploy/`（k3s manifests / nginx 設定）、`src/lib/analytics.ts`

**Estimated scope:** M

## Task 14: 品牌頁 CTA 更新

**Description:** 在個人品牌頁 repo 的 `/dicom-playground` 頁將「規劃中」改為正式介紹 + CTA 連到 `https://dicom-playground.chin0.com`。

**Acceptance criteria:**
- [ ] 品牌頁該頁含指向工具站的 CTA 連結且文案不再寫「尚未上線」
- [ ] 品牌頁其餘頁面與導覽不變動

**Verification:**
- [ ] Manual check: 品牌頁 build 並確認連結可達工具站

**Dependencies:** Task 13

**Files likely touched:**
- （品牌頁 repo 內）`/dicom-playground` 頁面檔

**Estimated scope:** S

## Checkpoint: Complete

- [ ] Spec Success Criteria 逐條驗收（site-shell / dicom-core / viewer / tag-inspector / snap / faker / deploy）
- [ ] `docs/test-fixtures.md` 與 PRD §4 宣稱清單一致
- [ ] 人工審核（上線核准）後部署正式網域
