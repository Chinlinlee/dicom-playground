# Implementation Plan: dicom-playground — V1

Source spec: `docs/spec/SPEC-dicom-playground.md`（approved）
Capability map: `docs/spec/capability-map.md`
Task list target: `tasks/todo.md`（完整 acceptance criteria / verification / files 在該檔）

## Overview

以 Astro SSG 建立工具站骨架與五條 thick-page 路由，依 `dicom-core`（解析、偵測、IndexedDB 沿用）為底座，垂直切片交付 Viewer → Tag Inspector → Snap → Faker，輔以測試影像產生管線、HTJ2K/標頭 spike、k3s 部署與 GoatCounter。每個任務完成時系統維持可建置、可測狀態。

## Architecture Decisions

- Astro SSG + React `client:only` islands：厚頁內容 prerender 在靜態 HTML（SEO/AISEO），工具 JS/WASM 只在工具頁 client 載入（spec Decisions 前文、PRD §6.2）
- Cornerstone3D 負責解碼渲染，codec 依 transfer syntax lazily 載入；dcmjs 只負責解析與 Faker 寫檔（PRD §6.3）
- 跨頁檔案沿用走 IndexedDB Blob，失敗退回重新選檔（Q3）；全程零伺服器運算、上傳與後端皆不存在
- 依賴方向底向上建：`site-shell` + `dicom-core` 先行，工具模組接上同一底座；`snap` 依賴 `viewer`，`faker` 只依賴 `dicom-core` 與 Viewer 解碼結果驗收
- 高風險先行：fixture 產生管線與 HTJ2K/COOP-COEP spike 排在工具完成度驗收之前，避免格式宣稱在最後才爆掉

## Task List（索引，詳細內容見 tasks/todo.md）

### Phase A: Foundation（site-shell + dicom-core）

- [ ] Task 1: Scaffold 與工具鏈（pnpm、Astro、TS、Tailwind、Vitest、Playwright）
- [ ] Task 2: site-shell 五路由 thick page 版型、MDX 內容、SEO/JSON-LD/sitemap/robots、`/en` 預留
- [ ] Task 3: dicom-core 解析與 transfer syntax 偵測/支援判定（含 unit tests）
- [ ] Task 4: IndexedDB 檔案沿用與共用上傳/更換/清除元件

### Checkpoint A（Tasks 1–4）

- [ ] Build 成功、unit tests 通過、五頁無 JS 可讀 HTML 斷言通過、人工審核

### Phase B: Viewer 與格式驗證（高風險）

- [ ] Task 5: 測試影像管線（基底影像＋本機轉檔、來源登記 wiki、MPEG 負面 fixture）
- [ ] Task 6: Viewer 垂直切片（Cornerstone 初始化、uncompressed 渲染、窗寬窗位、縮放）
- [ ] Task 7: Viewer 完整化（多幀、lazily codec、§4 格式矩陣 e2e、不支援錯誤訊息）
- [ ] Task 8: HTJ2K 與 COOP/COEP spike（實測定案、回寫 PRD §4 與 spec）

### Checkpoint B（Tasks 5–8）

- [ ] 格式矩陣逐項實測結果有fixture佐證、HTJ2K/標頭結論有紀錄、人工審核

### Phase C: 其餘工具（可平行）

- [ ] Task 9: Tag Inspector（列表、搜尋、複製、關鍵欄位突出）
- [ ] Task 10: Snap（viewport PNG 匯出、預覽非空檢查、檔名去敏感化）
- [ ] Task 11: Faker 產生核心（三像素來源、JPEG Baseline、上傳一圖一 Instance、unit tests）
- [ ] Task 12: Faker UI（表單、圖片排序、zip 下載、丟回 Viewer 閉環）

### Checkpoint C（Tasks 9–12）

- [ ] 每工具 e2e 一條流程通過、人工審核

### Phase D: 部署與收尾

- [ ] Task 13: k3s 靜態部署（`dicom-playground.chin0.com`）＋GoatCounter 容器與事件接線
- [ ] Task 14: 個人品牌頁 CTA 更新（品牌頁 repo，供連到工具站）

### Checkpoint: Complete

- [ ] Spec Success Criteria 逐條驗收、文件（test-fixtures wiki）齊全、人工審核後上線

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Cornerstone/codec 版本行為差異（尤以 codec 大版本） | High | Task 6 先以 uncompressed 最小切片驗證初始化路徑；格式擴充逐項 fixture 實測，不一次全上 |
| WASM 下載量與首次解碼延遲衝擊「10 秒看到影像」 | High | codec lazily 載入（Task 7 強制驗證內容頁零 WASM、工具頁只載命中格式）；格式矩陣量測首次載入時間並記錄 |
| HTJ2K codec 未達可宣稱標準 | Med | Task 8 spike 條件式定案，失敗列不支援，不擋上線（Q5） |
| Safari IndexedDB 配額/驅逐導致跨頁沿用失敗 | Med | Task 4 設計退回重新選檔的可恢復狀態；e2e 涵蓋無存檔路徑 |
| 大檔（數百 MB）記憶體上限 | Med | 於格式矩陣之外加一支大檔手工驗收；不足時依 PRD 評估 dcmjs-stream，不先行宣稱 |
| 範例影像授權或來源不明 | High | Task 5 強制登記 `docs/test-fixtures.md` 再入庫，未登記不得加入（Q2） |
| Astro SSG 階段誤執行 client 程式（window 未定義） | Med | 工具一律 `client:only`＋動態 import；Checkpoint A 的 build 與無 JS 斷言把關 |
| COOP/COEP 需求誤判、全域標頭破壞跨來源資源 | Low | Task 8 實測定案，依 Q8 僅評估 credentialless 寬鬆模式 |

## Parallelization Opportunities

- Safe to parallelize：Task 9（Tag Inspector）與 Task 6–7（Viewer）同依賴 Task 3/4 底座、互不相依，可平行；Task 13 的 GoatCounter 容器與工具開發平行；`docs/test-fixtures.md` 登記隨 Task 5 進行
- Must be sequential：Task 3 → 4 → 工具模組（共用 dicom-core 契約先定）；Task 6 → 7 → 10（Snap 依賴 Viewer）；Task 11 → 12
- Needs coordination：Task 5 的 fixture 產出格式需先與 Task 7 的格式矩陣清單對齊；Task 8 結論需在 Task 7 宣稱清單定案前回寫

## Open Questions

- 無（spec Q1–Q8 已定案）。Task 5 執行時基底影像的具體選擇與 Task 8 的實測結果屬執行期紀錄，回寫 `docs/test-fixtures.md`、spec 與 PRD §4。
