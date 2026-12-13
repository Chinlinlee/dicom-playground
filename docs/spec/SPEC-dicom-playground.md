# Spec: dicom-playground — V1

Status: approved（Phase 1 於 2026-12-12 核准，含 Q1–Q8 定案）
來源：`docs/dicom-playground-PRD.md`（v2，技術規劃已於訪談中確認）
模組對應：見 `docs/spec/capability-map.md`，本 spec 的 Success Criteria 以模組 id 標示歸屬

## Assumptions（寫 spec 前先表面化，有誤請直接糾正）

1. 目標瀏覽器為支援 WASM 的現代瀏覽器（Chrome/Edge/Firefox/Safari 近期版本），不支援舊瀏覽器降級路徑
2. 工具站為全新專案，從零建置；`dicom-snap`、`dicom-faker` 只作為邏輯移植來源，不以套件或子路徑依賴引入其程式碼
3. 部署為純靜態（Checkpoint #18 修訂，取代原 k3s 靜態容器規劃）：Astro 建置產出 `dist/`，由 VPS host 上的 `python http.server`（systemd）服務 release 目錄（webhook pull 建置 → 切 `current` symlink → 只綁 host bridge 位址 `HOST_BIND_IP`，未設定 fail-closed）；k8s 僅以 Gateway（終止 TLS）+ HTTPRoute + Service/手動 EndpointSlice 轉送到 host，工具站本身不進 k8s Deployment。無 Node SSR server、無工具站資料庫、無 API 後端（GoatCounter 例外：單容器 + SQLite 跑在 k8s，見 Q7）
4. 套件管理器用 pnpm（已定案，見 Decisions Q1）
5. 範例影像全部可公開：去識別化或程序產生，不得含真實病人資料
6. 個人品牌頁維持既有站台，只改 `/dicom-playground` 頁放介紹與 CTA，不在本 spec 實作範圍內建置工具
7. 工具站網域為 `dicom-playground.chin0.com`（已定案，見 Decisions Q6）

## Decisions（Open Questions 定案紀錄）

原本的 Open Questions 已逐題討論定案（Q1–Q8），紀錄如下：

- Q1 套件管理器：pnpm
- Q2 範例影像：單一去識別化基底影像 + 本機轉檔產生各 transfer syntax 變體（不逐格式外找）；每一份測試影像的來源、授權、轉檔工具與參數逐份登記於 `docs/test-fixtures.md`（wiki），未登記不得加入
- Q3 跨工具頁檔案沿用：IndexedDB 存 Blob（File 本體 + 檔名，同站本機），工具頁自動讀取並提供更換/清除入口；儲存不可用或配額不足時退回該頁重新選檔，設計為可恢復狀態，不冒充成功
- Q4 Faker 下載：zip 單一下載，內部目錄沿用舊 CLI 結構（StudyUID/SeriesUID/InstanceNumber.dcm）
- Q5 HTJ2K：條件式支援。以同一基底在本機用 OpenJPH encoder 產出 HTJ2K 測試檔實測 Cornerstone codec（OpenJPH）；測得過才於 PRD §4 宣稱支援，測不過列入 v1 不支援清單，不擋 v1 上線。**結果（Task 8，2026-12-12）**：HTJ2K Lossless/Lossy fixture 實測解碼通過，已轉 supported（OpenJPH 0.33.0 本機 MinGW 建置，SIMD 建置在本機 crash 故用 OJPH_DISABLE_SIMD=ON）
- Q6 網域：`chin0.com` 旗下 `dicom-playground.chin0.com` 為工具站 canonical 網域
- Q7 分析：同 VPS 自架 GoatCounter（單容器、SQLite；不用 Umami+Postgres 的較重組合，也不用需 ClickHouse 的 Plausible）；事件僅頁面瀏覽、工具使用、transfer syntax 類別，絕不記錄檔名與標籤值
- Q8 WASM 標頭：預設不設 COOP/COEP；整合階段逐 codec 實測無 isolation 下解碼與 SIMD 路徑，若有 codec 確實需要，再評估 `COEP: credentialless` 的寬鬆模式，不全域上 `require-corp`。**結果（Task 8，2026-12-12）**：preview/e2e 全程無 COOP/COEP 標頭，12 種格式（含 CharLS/libjpeg/OpenJPEG/OpenJPH WASM）皆解碼通過，維持不設標頭；SIMD 路徑未逐一驗證、Safari 未實測，不宣稱

## Objective

建一個獨立部署在自有 VPS 的 DICOM Playground 工具站：開啟工具頁就能拖入 `.dcm` 在瀏覽器內看影像（Cornerstone3D）、看標籤、匯出 PNG 快照，或產生假 DICOM 下載測試，檔案全程不離開瀏覽器。

使用者：DICOM/PACS 開發者、QA/測試工程師、學生、需要貼圖到文件/issue 的人。

成功樣貌：訪客從 Google 直接落到任一工具頁（每條工具路由獨立可索引的厚頁），10 秒內拖入範例或自己的檔案看到影像與標籤；搜尋「線上看 DICOM」「DICOM viewer online」「產生假 DICOM」及不執行 JS 的 AI 爬蟲都能讀到頁面靜態內容。

## Tech Stack

- Astro（SSG，建於 Vite 上）— 站台骨架、路由、MDX 厚頁內容、i18n 路由預留
- React（Astro islands，`client:only`）— 四個工具的互動元件，Cornerstone 相關邏輯僅在 client 執行
- Cornerstone3D（`@cornerstonejs/core`、`@cornerstonejs/tools`、`@cornerstonejs/dicom-image-loader`）— 影像解碼與渲染
- `@cornerstonejs/codecs` — 瀏覽器內 WASM/JS codec（libjpeg-turbo、OpenJPEG、CharLS、OpenJPH 等），依 transfer syntax lazily 載入
- dcmjs — 標籤解析（Tag Inspector、transfer syntax 偵測）與 Faker 產出 DICOM bytes
- TypeScript（strict）、Tailwind CSS（沿用 dicom-snap 的工具鏈習慣）
- 測試：Vitest（unit）、Playwright（e2e）
- 分析：GoatCounter 自架（單容器，與工具站同 VPS，見 Decisions Q7）
- 瀏覽器儲存：IndexedDB（原生 API，跨工具頁沿用已拖入檔案，見 Decisions Q3）

版本於 scaffold 時釘版確認，不在 spec 鎖死未驗證的號碼（見 Boundaries：新增/升級依賴先詢問）。

## Commands

專案 scaffold 後建立，腳本名稱如下（套件管理器見 Assumptions 第 4 點）：

```bash
pnpm install
pnpm run dev        # 本機開發
pnpm run build      # astro build，產出 dist/ 靜態站
pnpm run preview    # 本機預覽建置結果
pnpm run check      # astro check + 型別檢查
pnpm run lint       # ESLint
pnpm run test       # Vitest unit
pnpm run test:e2e   # Playwright e2e（需先 pnpm run build）
```

## Project Structure

```
src/
  pages/            → Astro 路由：index.astro、viewer.astro、tags.astro、faker.astro、snap.astro
  layouts/          → ThickPageLayout（H1 → 免責聲明 → 工具區 → 說明/FAQ → 相關工具，順序固定）
  content/          → 每個工具頁的 MDX 厚頁內容（用途、步驟、格式清單、FAQ），與工具元件分離
  components/       → React islands（client:only）：Viewer、TagInspector、Snap、Faker
  lib/dicom/        → dicom-core：檔案攝入、dcmjs 解析、transfer syntax 偵測/支援判定、跨頁檔案沿用
  lib/faker/        → Faker 產生邏輯（像素來源、dcmjs 寫檔、zip 打包）
  lib/cornerstone/  → Cornerstone 初始化、codec lazily 載入、viewport 操作封裝
tests/
  unit/             → 純邏輯測試（解析、偵測、Faker 產生）
  e2e/              → Playwright 工具流程（拖範例→看影像/標籤→匯出/產生→丟回Viewer）
  fixtures/         → 去識別化測試 DICOM（每種 transfer syntax 各一份）
docs/
  dicom-playground-PRD.md  → PRD（gitignored，本地文件）
  spec/                    → 本目錄：capability-map.md、SPEC-dicom-playground.md
  test-fixtures.md         → 測試影像來源 wiki：每份 fixture 的出處、授權、轉檔參數（Q2 定案）
```

## Code Style

- TypeScript strict；React 元件沿用來源專案習慣（函式元件、具名 handler），但不得在 SSG 階段執行 `window`/Cornerstone
- 厚頁內容一律與工具元件分離：說明/FAQ 寫在 MDX，不寫死在 React island 裡（SEO 內容不進 JS bundle）
- Cornerstone 一律 client 動態載入，codec 依 transfer syntax lazily 載入，禁止全載：

```tsx
// src/components/Viewer.tsx — Astro client:only island，僅瀏覽器執行
import { useEffect, useRef } from 'react';
import { detectTransferSyntax, isSupported } from '../lib/dicom/transferSyntax';

export function Viewer({ file }: { file: File }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ts = await detectTransferSyntax(file);
      if (!isSupported(ts)) {
        // 明確顯示不支援原因與 UID，不渲染空白畫面（PRD §4 原則）
        return;
      }
      // 依 ts 動態 import 對應 codec 並初始化 Cornerstone viewport
      const cornerstone = await import('@cornerstonejs/core');
      if (!cancelled && ref.current) {
        cornerstone.init(ref.current);
      }
    })();
    return () => { cancelled = true; };
  }, [file]);

  return <div ref={ref} className="viewer-viewport" />;
}
```

- 檔名：元件 PascalCase、lib 檔案 camelCase、路由檔小寫對應 URL
- 任何顯示錯誤都必須帶原因（transfer syntax UID、檔案解析失敗位置），禁止靜默失敗與假裝成功

## Testing Strategy

- Unit（Vitest，`tests/unit/`）：`dicom-core` 的 transfer syntax 偵測/支援判定（涵蓋 §4 支援與不支援清單）、Faker 產生邏輯（四層 UID 非空、JPEG Baseline 標記、一圖一 Instance 的 InstanceNumber 遞增）、上傳圖片轉 DICOM 的尺寸/方向處理。純邏輯不依賴 DOM/WASM
- E2E（Playwright，`tests/e2e/`）：每個工具頁各至少一條流程 — Viewer 開範例影像並調窗寬窗位；Tags 搜尋關鍵 tag 並斷言 TransferSyntax UID 可見；Snap 匯出 PNG 並檢查非全黑/全白；Faker 產生下載後丟回 Viewer 可開
- 格式矩陣（手工驗收＋fixture）：§4 宣稱支援的每一種 transfer syntax 備一份去識別化 fixture 實測可顯示（依 Q2 策略由單一基底影像本機轉檔產生，來源登記於 `docs/test-fixtures.md`）；MPEG fixture 驗證顯示明確不支援訊息。未實測的格式不得對外宣稱支援
- SSG 驗證（建置檢查）：`pnpm run build` 後以無 JS 方式讀取每條路由的 HTML，斷言 H1、說明段落、FAQ、JSON-LD 存在；內容頁不得包含工具 JS/WASM chunk 參照

## Boundaries

- Always（總是做）：
  - 檔案只在瀏覽器處理：不上傳、不記錄影像內容、不呼叫外部服務（像素來源採程序產生，不連外抓圖）
  - 不支援的 transfer syntax 顯示原因與 UID；厚頁免責聲明（非醫療器材、不用於診斷）固定在工具正上方
  - 建置產出的每條路由都先驗證靜態 HTML 可讀內容，再算完成
  - 依賴釘版、lockfile 進版控
- Ask first（先詢問）：
  - 新增或升級任何套件大版本（尤其 Cornerstone/codecs 大版本變動可能改 codec 行為）
  - 更動路由結構、版型順序（工具第一屏、說明在下方）或 i18n 策略
  - 引入 GoatCounter 以外的任何遠端請求或第三方服務（如字型 CDN、外部圖片來源、第三方分析）— 與「不連外」原則相關；GoatCounter 已定案自架（Q7），不在此限，但其事件欄位增項仍須先詢問
  - 更動 Faker 產出 transfer syntax（超出 JPEG Baseline）
- Never（永遠不做）：
  - 把使用者檔案上傳伺服器、做伺服器端轉碼、或以任何形式在伺服器保存影像
  - 宣稱未經 fixture 實測的格式支援（尤其 JPEG 2000 Part 2 Multicomponent、HTJ2K 成熟度未驗證前）
  - 在範例影像放真實病人資料；在快照/產生檔檔名放病人敏感欄位
  - 把 dicom-snap 的 tRPC/DB/上傳架構搬進新站

## Success Criteria

- [site-shell] `pnpm run build` 產出五條路由（`/`、`/viewer`、`/tags`、`/faker`、`/snap`）的獨立靜態 HTML；無 JS 讀取每頁皆含該頁 H1、說明、FAQ 與 JSON-LD，落地頁不含工具 WASM/JS chunk
- [site-shell] 每頁 title/description/OG 相異且正確；`sitemap.xml`、`robots.txt` 存在；路由表無語言前綴，`/en` 結構已預留（但無空殼英文頁）
- [dicom-core] 拖放或選取 `.dcm` 後產生解析結果：基本資訊（尺寸、幀數、modality）與 transfer syntax UID 可供各工具讀取；無法解析時顯示明確錯誤而非空白
- [viewer] §4 宣稱支援格式（uncompressed、RLE、JPEG、JPEG Lossless、JPEG-LS、JPEG 2000，HTJ2K 視驗證結果）各以 fixture 驗證可顯示影像並可調窗寬窗位/多幀/縮放；MPEG fixture 顯示不支援原因與 UID；範例影像進頁可直接試
- [tag-inspector] 能列出全部 tag、可搜尋、可複製，Patient/Study/Series/Instance UID、Modality、Transfer Syntax UID 突出顯示，compressed 類型一眼可見
- [snap] 選定幀與窗寬窗位後匯出 PNG/JPEG（品質滑桿可調，調整確實改變輸出位元組）/J2K 無損單幀，PNG/JPEG 匯出前預覽、畫面與 Viewer 一致且非全黑/全白，檔名不含病人姓名等敏感欄位；資料夾批次逐檔以其自身 Window tag 匯出全部幀（或只首幀）打包單一 zip，不支援/非 DICOM 檔案逐項錯誤隔離，批次不寫入跨頁共用檔案狀態
- [faker] 預設值（1 病患/1 檢查/1 系列/1 影像/1 幀）可產生並被 Viewer 開啟；三種像素來源（程序圖形、程序隨機彩色、上傳圖片序列）皆能產出 JPEG Baseline 假檔；上傳模式中 index 順序即 InstanceNumber 順序，一圖一 Instance；產出明確標示為模擬資料
- [deploy] `dist/` 以 host 靜態部署於 VPS（webhook pull 建置 → systemd 靜態伺服器綁 host bridge 位址（HOST_BIND_IP）→ Traefik HTTPRoute，`dicom-playground.chin0.com`）後，五條路由與 WASM 資產皆可正確存取（MIME type 正確），全程零伺服器運算路徑；GoatCounter 以單容器同 VPS 運作且不記錄檔名/標籤值（此模型取代原「靜態容器部署」規劃，Checkpoint #18 修訂）

## Out of Scope (Deferred)

- 英文版內容（`/en`）：v1 只做繁中，英文厚頁是翻譯加內容維護的雙倍成本，驗證繁中流量後再補
- Faker 多格式編碼（uncompressed/RLE/JPEG-LS/JPEG 2000 產出）：Viewer 解碼廣支援已滿足主要需求，編碼是另一個工作量（encoder WASM 與參數驗證）
- MPEG/JPIP 解碼：無瀏覽器 codec，連同 Part 2 Multicomponent 一起等 codec 成熟或另案評估
- 登入、金流、團隊共用範例庫：PRD 明列非目標，之後若收費再議
- 伺服器轉碼/API 批次產生：與「檔案不離開瀏覽器」原則衝突，除非產品定位改變，否則不排入
- 診斷功能與任何診斷宣稱：本站明確非醫療器材
- 把上傳圖片做成 multiframe 單 Instance：已決定沿用一圖一 Instance 語意，不做同尺寸強制與 cine 標籤那組工作

## Open Questions

無。原 8 題已逐題討論並定案，紀錄於上方 Decisions（Q1–Q8）。其中兩項屬實作期驗證事項、非決策未定：基底影像的選擇與轉檔參數登記於 `docs/test-fixtures.md`；HTJ2K 與 COOP/COEP 依 Q5/Q8 的實測規則處理，結果回寫本 spec 與 PRD §4。
