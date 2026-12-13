# DICOM Playground

**DICOM，輕鬆搞定。** 在瀏覽器裡直接看影像、查標籤、匯出截圖、產生假的測試 DICOM —
不用安裝任何桌面軟體，檔案一步都不出本機。

🌐 線上版：<https://dicom-playground.chin0.com>

[![DICOM Playground promotion video](promo/video/poster.png)](https://raw.githubusercontent.com/Chinlinlee/dicom-playground/main/promo/video/dicom-playground-promo.mp4)

▶ [Watch the promotion video（MP4，32 秒，直接播放）](https://raw.githubusercontent.com/Chinlinlee/dicom-playground/main/promo/video/dicom-playground-promo.mp4)

## 功能

| 工具 | 路由 | 做什麼 |
|---|---|---|
| DICOM Viewer | `/viewer` | 拖入 `.dcm` 直接看圖；拖曳調整窗寬窗位、滾輪縮放、多幀（multiframe）切換 |
| 標籤檢視器 | `/tags` | 列出全部標籤（group / element / VR / 值），關鍵 UID 與 Transfer Syntax 突出顯示，可搜尋、複製 |
| 截圖匯出 | `/snap` | 匯出當前幀與目前窗寬窗位畫面（PNG / JPEG / J2K），或整夾批次轉檔打包 zip |
| 假檔產生器 | `/faker` | 產生測試用假 DICOM（圖形幀、隨機彩色圖或上傳圖片序列），單一 zip 下載 |

## 支援的 Transfer Syntax

Viewer 依檔案實際 Transfer Syntax 只載入命中格式的 WASM 解碼器，支援清單與
實測 fixture 一致（見 [`docs/test-fixtures.md`](docs/test-fixtures.md)）：

- 未壓縮：Implicit VR LE、Explicit VR LE、Explicit VR BE、Deflated Explicit VR LE
- RLE Lossless
- JPEG Baseline、JPEG Extended、JPEG Lossless
- JPEG-LS（lossless 與 near-lossless）
- JPEG 2000（lossless 與 lossy）
- HTJ2K（lossless 與 lossy）

不支援 MPEG-2 / MPEG-4 影片格式與 JPIP — 瀏覽器沒有對應的解碼器，工具會明確顯示
不支援的理由與 UID，不會顯示空白畫面。

## 快速開始

前置：Node.js 與 pnpm（`packageManager` 已在 `package.json` 釘版）。

```bash
pnpm install
pnpm run dev        # 開發伺服器
pnpm run build      # 建置靜態站到 dist/
pnpm run preview    # 預覽建置結果（port 4322）
```

常用檢查：

```bash
pnpm run check      # astro check 型別檢查
pnpm run lint       # ESLint
pnpm run test       # Vitest 單元測試
pnpm run test:e2e   # Playwright 端到端測試
```

## 隱私與安全模型

- **檔案只在本機瀏覽器處理**：解析、解碼、匯出、產生假檔全部在本機完成，
  不上傳到任何伺服器，標籤值也不會送出。
- 仍建議只開啟已經去識別化的檔案，並遵守你所屬機構的規範。
- 本站是開發與學習工具，**非醫療器材，不用於診斷**；匯出影像只是螢幕畫面快照，
  不具原始 DICOM 的完整資訊。Faker 產出的假 DICOM 一律標示為模擬資料，
  只能用於開發與測試環境。

## 技術棧

- [Astro](https://astro.build) 7 + React 19 + Tailwind CSS 4
- [Cornerstone3D](https://cornerstonejs.org) 5（影像渲染與工具、WASM 解碼器）
- dcmjs / dicom-parser（DICOM 解析與寫入）
- 解碼器以 WASM 按需載入：CharLS（JPEG-LS）、libjpeg-turbo、OpenJPEG（JPEG 2000）、OpenJPH（HTJ2K）

## 專案結構

```text
src/
  pages/        五條路由：首頁與四個工具頁
  content/      各工具頁的說明文案（MDX）
  components/   React 工具元件（Viewer、TagInspector、Snap、Faker、HomeDrop）
  lib/          DICOM 解析、轉檔與共用邏輯
  workers/      背景 worker
  layouts/      頁面版型
tests/
  unit/         Vitest 單元測試
  e2e/          Playwright 端到端測試（Viewer 解碼矩陣在此驗證）
  fixtures/     測試影像與產生腳本（來源登記見 docs/test-fixtures.md）
docs/
  spec/         規格文件
deploy/         部署設定（host 靜態站 + k8s GoatCounter）
promo/          Promotion video 的 Remotion 原始碼與成品
```

## Promotion Video

片頭連結的影片以 [Remotion](https://www.remotion.dev) 製作，原始碼在 `promo/`：

```bash
cd promo
pnpm install
pnpm run render     # 重新渲染 promo/out/dicom-playground-promo.mp4
pnpm run studio     # 在 Remotion Studio 預覽調整
```

成品副本放在 [`promo/video/dicom-playground-promo.mp4`](promo/video/dicom-playground-promo.mp4)，
畫面文案與支援格式宣稱以本 README 及 `docs/test-fixtures.md` 為準。
注意：Remotion 本身採用其雙層授權（個人與小規模組織免費使用，大型營利組織需取得
Company License），詳見 Remotion 官方授權；本專案的 MIT 授權不及於 Remotion 本體。

## 貢獻

任務以 GitHub Issues 追蹤，見 [`AGENTS.md`](AGENTS.md) 的工作規則
（例如：測試影像必須先登記來源才能入庫、新增遠端請求需先開 issue 討論）。

## License

[MIT](LICENSE) — Copyright (c) 2026 Chinlinlee。

第三方套件保留各自的授權（主要依賴皆為 MIT，`pako` 為 MIT AND Zlib，
Playwright / TypeScript 等開發依賴為 Apache-2.0）；Remotion 及其授權條件見上方
Promotion Video 一節。
