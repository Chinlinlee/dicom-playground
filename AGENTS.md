# AGENTS.md

## 專案概覽

dicom-playground：瀏覽器內的 DICOM 工具箱（Viewer、Tag Inspector、Snap、Faker），獨立工具站部署於 `dicom-playground.chin0.com`。規格以 `docs/spec/SPEC-dicom-playground.md`（approved）為準，模組邊界見 `docs/spec/capability-map.md`，`docs/dicom-playground-PRD.md` 是本地文件（gitignored，不進版控，clone 後不會存在）。

## 任務追蹤：GitHub Issues（唯一任務清單）

- 本 repo 的任務一律以 GitHub Issues 追蹤，**不要建立或維護 `tasks/todo.md`**。整體計畫（架構決策、風險、任務排序）記於對應階段的 checkpoint issue，任務內容只存在各 issue，不另設 plan 文件。
- 每個新任務開一個 issue，標題格式：`[Task N] <短標題>`，必須包含模組 id（`site-shell`、`dicom-core`、`viewer`、`tag-inspector`、`snap`、`faker`、`deploy`），並以同名 label 標示。
- Issue body 必須包含：Description、Acceptance criteria（可勾選、具體可測）、Verification（測試/建置/手工檢查指令）、Dependencies（以 `Blocked by #N` 表示）、Files likely touched、Estimated scope（XS/S/M/L）。
- Checkpoint 開成獨立 issue 並加 `checkpoint` label，內容為該階段全部任務的驗收清單；任務全數完成並通過 verification 後才關閉 checkpoint。
- 每個任務 issue 建立後必須加入所屬 checkpoint issue 的 sub-issues（GitHub sub-issues 功能），以該 checkpoint 的子任務清單為進度總覽；新增任務時一併掛載，不得只靠標題編號關聯。
- 完成任務後，在對應 issue 貼上 verification 結果（指令與輸出重點）再關閉；範圍變更先改 issue 內容，不要靜默擴大。
- 任何有畫面更動的任務（頁面、元件、樣式），完成前必須用 agent-browser 截 before/after 對照圖並**附到對應 issue/PR 留言**；純邏輯/設定任務無畫面變更者免附。流程：agent-browser 截圖（Moli CDP）→ before-and-after skill 的 `format.mjs` 產生 marked block → `gh issue comment --attach <png>`（需 gh ≥ 2.107，本機舊版無 `--attach`，用新版 binary 暫存於 `docs/evidence/gh-new`）→ 確認留言 body 已改寫為 `user-attachments` URL → 刪除本機圖檔。截圖只存本機暫存（`docs/evidence/`，已 gitignore），**禁止進版控**。
- 既有 14 個任務與 4 個 checkpoint 已於建置初期自 `tasks/todo.md` 遷移至 GitHub Issues 對應編號（見 `tasks/plan.md` 索引），遷移後 `tasks/todo.md` 已刪除。

## 工作規則（來自 spec Boundaries）

- 檔案只在瀏覽器處理：禁止上傳伺服器、伺服器轉碼、或任何後端保存影像。
- Throwaway：一次性驗證腳本用完即刪，不留在 repo。
- 測試影像每份必須登記於 `docs/test-fixtures.md`（來源、授權、轉檔工具與參數）後才能入庫。
- 新增/升級套件大版本、更動路由或版型順序、引入 GoatCounter 以外的遠端請求：先開 issue 討論，不要直接改。
- UI/行銷宣稱涉及 transfer syntax 支援時，必須與實測 fixture 一致（見 PRD §4 與 `docs/test-fixtures.md`）。

## 常用指令（scaffold 後以 package.json 為準）

```bash
pnpm install
pnpm run dev
pnpm run build
pnpm run check
pnpm run lint
pnpm run test
pnpm run test:e2e
```
