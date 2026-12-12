# Implementation Plan: dicom-playground — V1

Source spec: `docs/spec/SPEC-dicom-playground.md`（approved）
Capability map: `docs/spec/capability-map.md`
Task list target: GitHub Issues（完整 acceptance criteria / verification / files 在各 issue，見下方索引；規則見 `AGENTS.md`）

## Overview

以 Astro SSG 建立工具站骨架與五條 thick-page 路由，依 `dicom-core`（解析、偵測、IndexedDB 沿用）為底座，垂直切片交付 Viewer → Tag Inspector → Snap → Faker，輔以測試影像產生管線、HTJ2K/標頭 spike、k3s 部署與 GoatCounter。每個任務完成時系統維持可建置、可測狀態。

## Architecture Decisions

- Astro SSG + React `client:only` islands：厚頁內容 prerender 在靜態 HTML（SEO/AISEO），工具 JS/WASM 只在工具頁 client 載入（spec Decisions 前文、PRD §6.2）
- Cornerstone3D 負責解碼渲染，codec 依 transfer syntax lazily 載入；dcmjs 只負責解析與 Faker 寫檔（PRD §6.3）
- 跨頁檔案沿用走 IndexedDB Blob，失敗退回重新選檔（Q3）；全程零伺服器運算、上傳與後端皆不存在
- 依賴方向底向上建：`site-shell` + `dicom-core` 先行，工具模組接上同一底座；`snap` 依賴 `viewer`，`faker` 只依賴 `dicom-core` 與 Viewer 解碼結果驗收
- 高風險先行：fixture 產生管線與 HTJ2K/COOP-COEP spike 排在工具完成度驗收之前，避免格式宣稱在最後才爆掉

## Task List（GitHub Issues 索引）

任務一律以 GitHub Issues 追蹤（見 `AGENTS.md`），本段只保留編號索引，不重複任務內容。原 `tasks/todo.md` 的 14 任務＋4 checkpoint 已遷移至 Issues #1–#18，遷移後 todo.md 刪除。

### Phase A: Foundation（site-shell + dicom-core）

- [Task 1](https://github.com/Chinlinlee/dicom-playground/issues/1): Scaffold 與工具鏈
- [Task 2](https://github.com/Chinlinlee/dicom-playground/issues/2): site-shell 五路由與 thick page 版型
- [Task 3](https://github.com/Chinlinlee/dicom-playground/issues/3): dicom-core 解析與 transfer syntax 判定
- [Task 4](https://github.com/Chinlinlee/dicom-playground/issues/4): IndexedDB 檔案沿用與共用上傳元件

### Checkpoint A

- [Checkpoint A](https://github.com/Chinlinlee/dicom-playground/issues/5): Tasks 1–4 驗收

### Phase B: Viewer 與格式驗證（高風險）

- [Task 5](https://github.com/Chinlinlee/dicom-playground/issues/6): 測試影像管線
- [Task 6](https://github.com/Chinlinlee/dicom-playground/issues/7): Viewer 垂直切片
- [Task 7](https://github.com/Chinlinlee/dicom-playground/issues/8): Viewer 完整化與格式矩陣
- [Task 8](https://github.com/Chinlinlee/dicom-playground/issues/9): HTJ2K 與 COOP/COEP spike

### Checkpoint B

- [Checkpoint B](https://github.com/Chinlinlee/dicom-playground/issues/10): Tasks 5–8 驗收

### Phase C: 其餘工具（可平行）

- [Task 9](https://github.com/Chinlinlee/dicom-playground/issues/11): Tag Inspector
- [Task 10](https://github.com/Chinlinlee/dicom-playground/issues/12): Snap
- [Task 11](https://github.com/Chinlinlee/dicom-playground/issues/13): Faker 產生核心
- [Task 12](https://github.com/Chinlinlee/dicom-playground/issues/14): Faker UI 與 zip 下載

### Checkpoint C

- [Checkpoint C](https://github.com/Chinlinlee/dicom-playground/issues/15): Tasks 9–12 驗收

### Phase D: 部署與收尾

- [Task 13](https://github.com/Chinlinlee/dicom-playground/issues/16): k3s 部署與 GoatCounter
- [Task 14](https://github.com/Chinlinlee/dicom-playground/issues/17): 品牌頁 CTA 更新

### Checkpoint: Complete

- [Checkpoint Complete](https://github.com/Chinlinlee/dicom-playground/issues/18): Spec Success Criteria 全驗收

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
