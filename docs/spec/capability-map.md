# Capability Map: dicom-playground

狀態：proposed（待審核，審核通過後各模組依序展開規格）

| Module id | Responsibility | Depends on |
|---|---|---|
| `site-shell` | Astro SSG 站台骨架：路由（`/`、`/viewer`、`/tags`、`/faker`、`/snap`）、thick page 版型、SEO/AISEO（title、OG、JSON-LD、sitemap、robots）、`/en` 路由預留、VPS host 靜態部署（k8s Gateway/HTTPRoute 轉送，見 SPEC [deploy]） | — |
| `dicom-core` | 檔案攝入（拖放/選取/範例）、dcmjs 標籤解析、transfer syntax 偵測與支援判定、跨工具頁檔案沿用機制、共用狀態模型 | — |
| `viewer` | Cornerstone3D 解碼渲染：窗寬窗位、多幀、放大縮小、依 transfer syntax lazily 載入 WASM codec、不支援格式的明確錯誤訊息 | `dicom-core` |
| `tag-inspector` | 全部 tag 列表（group/element/VR/值）、搜尋、複製、關鍵欄位與 transfer syntax 突出標示 | `dicom-core` |
| `snap` | 從 Cornerstone viewport 匯出單幀影像（PNG/JPEG 品質可調/J2K 無損，匯出前預覽）、資料夾批次逐檔×幀匯出打包單一 zip、檔名不含敏感欄位 | `viewer`、`dicom-core` |
| `faker` | 假 DICOM 產生（程序圖形幀／程序隨機彩色／上傳圖片序列三種像素來源、一圖一 Instance）、僅產出 JPEG Baseline、下載 zip 或多檔、產出可丟回 Viewer | `dicom-core` |

Build order: `site-shell`、`dicom-core` → `viewer`、`tag-inspector` → `snap`、`faker`

邊界原則：

- 硬體邊界在 `dicom-core`：解析、偵測、共用狀態只在這一模組做；`viewer` 只負責解碼渲染，`tag-inspector` 只讀解析結果
- `viewer` 與 `faker` 方向獨立：Viewer 解碼廣支援（§4 清單），Faker 只編碼 JPEG Baseline，互不依賴
- `snap` 單檔路徑依賴 `viewer` 的畫面；批次路徑另用 `dicom-core` 解析逐檔判定 transfer syntax，佇列只存 Snap 頁記憶體，不寫跨頁共用狀態
