# 測試影像來源（Test Fixtures Wiki）

> 規則（定案 Q2）：每一份測試 DICOM 都必須在下表登記來源。未登記來源的影像不得加入 repo 或對外宣稱。
> 策略：單一去識別化基底影像 + 本機轉檔產生各 transfer syntax 變體；HTJ2K 依 Q5 以 OpenJPH encoder 本機產生。
> 登記欄位：基底出處、授權、轉檔工具與參數、產出後驗證結果（Viewer 顯示／解碼正確性）。

## 基底影像與去識別化

- 基底：`CT_small.dcm`（pydicom 測試檔，128×128、16-bit signed、Explicit VR LE），下載自
  <https://raw.githubusercontent.com/pydicom/pydicom/main/src/pydicom/data/test_files/CT_small.dcm>（僅下載至暫存目錄，不入 repo）。
- 授權：該影像源自 NEMA WG-04 CT1 樣本縮小版，pydicom 專案（MIT）記載其相信該影像「no restriction believed」（無使用限制）；本 repo 僅收錄經下述去識別化與轉檔後的衍生檔。
- 去識別化（`dcmodify`，DCMTK 3.7.0，於任何轉檔之前執行）：
  - `PatientName (0010,0010)` → `TEST^FIXTURE`、`PatientID (0010,0020)` → `FIXTURE0001`
  - 刪除：OtherPatientIDsSequence (0010,1002)、出生日期 (0010,0030)、年齡 (0010,1010)、體重 (0010,1030)、機構名稱 (0008,0080)、轉診醫師 (0008,0090)、StationName (0008,1010)、時區 (0008,0201)、InstanceCreatorUID (0008,0014)，以及全部日期／時間欄位（(0008,0012)/(0013)、(0008,0020)–(0023)、(0008,0030)–(0033)）
  - `-ep` 刪除全部 private tags（原檔 0009/0011/0019 等 GE 私有群組全數移除）
  - `-gst -gse -gin` 重新產生 Study／Series／SOP Instance UID
- 再現方式：repo 根目錄執行 `bash tests/fixtures/generate-fixtures.sh`（需 DCMTK 3.7.0 於 PATH，及 python3 僅供 MPEG-2 負面測試的 meta 改標）。

## Fixtures

| 檔名 | Transfer Syntax | 基底來源 | 授權 | 轉檔工具與參數 | 驗證結果 |
|---|---|---|---|---|---|
| `ct-uncompressed.dcm`（34,244 bytes） | Explicit VR Little Endian `1.2.840.10008.1.2.1` | pydicom `CT_small.dcm`（去識別化基底，見上） | NEMA WG-04 CT1 縮小版，pydicom（MIT）記載「no restriction believed」 | `dcmconv +te` | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.1`；`dcm2pnm` 解碼成功（128×128）；PatientName/ID 已改寫、無 private tags |
| `ct-implicit-vr-le.dcm`（34,238 bytes） | Implicit VR Little Endian `1.2.840.10008.1.2` | 同上 | 同上 | `dcmconv +ti` | ✅ `dcmdump` 確認 (0002,0010)=LittleEndianImplicit（`1.2.840.10008.1.2`）；`dcm2pnm` 解碼成功；Viewer e2e 矩陣解碼通過（Checkpoint #18 補實測） |
| `ct-explicit-vr-be.dcm`（34,244 bytes） | Explicit VR Big Endian `1.2.840.10008.1.2.2` | 同上 | 同上 | `dcmconv +tb` | ✅ `dcmdump` 確認 (0002,0010)=BigEndianExplicit（`1.2.840.10008.1.2.2`）；`dcm2pnm` 解碼成功；Viewer e2e 矩陣解碼通過（Checkpoint #18 補實測） |
| `ct-deflated-explicit-vr-le.dcm`（23,325 bytes） | Deflated Explicit VR Little Endian `1.2.840.10008.1.2.1.99` | 同上 | 同上 | `dcmconv +td` | ✅ `dcmdump` 確認 (0002,0010)=DeflatedLittleEndianExplicit（`1.2.840.10008.1.2.1.99`）；`dcm2pnm` 解碼成功；Viewer e2e 矩陣解碼通過（Checkpoint #18 補實測） |
| `ct-rle-lossless.dcm`（22,708 bytes） | RLE Lossless `1.2.840.10008.1.2.5` | 同上 | 同上 | `dcmcrle` | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.5`（RLELossless）；`dcm2pnm` 解碼成功 |
| `ct-jpeg-baseline.dcm`（4,372 bytes） | JPEG Baseline (Process 1) `1.2.840.10008.1.2.4.50` | 同上 | 同上 | `dcmcjpeg +eb +be +q 90`（強制 8-bit；產出 BitsAllocated=8、PixelRepresentation=0，Rescale 已由 encoder 調整） | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.50`（JPEGBaseline）；`dcm2pnm` 解碼成功 |
| `ct-jpeg-extended.dcm`（4,388 bytes） | JPEG Extended (Process 2/4) `1.2.840.10008.1.2.4.51` | 同上 | 同上 | `dcmcjpeg +ee +be +q 90`（強制 8-bit，避免無 `+be` 時的 12-bit 產出） | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.51`（JPEGExtended:Process2+4）；`dcm2pnm` 解碼成功 |
| `ct-jpeg-lossless.dcm`（16,182 bytes） | JPEG Lossless, Process 14 `1.2.840.10008.1.2.4.57` | 同上 | 同上 | `dcmcjpeg +el +tl` | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.57`（JPEGLossless:Non-hierarchical:Process14）；`dcm2pnm` 解碼成功。註：此指令實產 UID 為 `.57`（Process 14），非研究筆記預期的 `.70`（JPEG Lossless SWL）；本專案 parser 兩者皆列 supported，登記以實測 `.57` 為準 |
| `ct-jpegls-lossless.dcm`（15,682 bytes） | JPEG-LS Lossless `1.2.840.10008.1.2.4.80` | 同上 | 同上 | `dcmcjpls +el` | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.80`（JPEGLSLossless）；`dcm2pnm` 解碼成功 |
| `ct-jpegls-nearlossless.dcm`（4,212 bytes） | JPEG-LS Near-lossless `1.2.840.10008.1.2.4.81` | 同上（unsigned 8-bit windowed 衍生基底，見轉檔欄） | 同上 | `make-jpegls-nearlossless.py`（pydicom，window −1024..3071→0..255、BitsStored 8）+ `dcmcjpls +en`（NEAR=2）。註：signed 原基底被 CharLS 近-lossless 拒絕，故衍生 8-bit 基底，bit depth 與其他變體不同 | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.81`；Viewer e2e 矩陣解碼通過（CharLS WASM） |
| `ct-jpeg2000-lossless.dcm`（15,176 bytes） | JPEG 2000 Lossless `1.2.840.10008.1.2.4.90` | 同上 | 同上 | GDCM 3.0.24 `gdcmconv -K`（GitHub malaterre/GDCM release Windows x86_64 zip，暫存本機） | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.90`；Viewer e2e 矩陣解碼通過（OpenJPEG WASM） |
| `ct-jpeg2000-lossy.dcm`（3,556 bytes） | JPEG 2000 Lossy `1.2.840.10008.1.2.4.91` | 同上 | 同上 | GDCM 3.0.24 `gdcmconv -K -Y -r 20`（lossy；GDCM 印 experimental 警告） | ✅ `dcmdump` 確認 (0002,0010)=`1.2.840.10008.1.2.4.91`；Viewer e2e 矩陣解碼通過（OpenJPEG WASM） |
| `ct-htj2k-lossless.dcm`（16,042 bytes） | HTJ2K Lossless `1.2.840.10008.1.2.4.201` | 同上 | 同上 | `make-htj2k.py`：pixel 轉 16-bit PGM（BE、two's complement bit pattern）→ OpenJPH 0.33.0 `ojph_compress -reversible true`（本機 MinGW 建置，`OJPH_DISABLE_SIMD=ON`：SIMD 建置在本機 crash）→ pydicom encapsulate 封裝 | ✅ pydicom 確認 (0002,0010)=`1.2.840.10008.1.2.4.201`；Viewer e2e 矩陣解碼通過（OpenJPH WASM） |
| `ct-htj2k-lossy.dcm`（1,872 bytes） | HTJ2K Lossy `1.2.840.10008.1.2.4.202` | 同上 | 同上 | `make-htj2k.py --lossy`：`ojph_compress -reversible false -qfactor 90`（同上建置） | ✅ pydicom 確認 (0002,0010)=`1.2.840.10008.1.2.4.202`；Viewer e2e 矩陣解碼通過（OpenJPH WASM） |
| `ct-multiframe-3.dcm`（99,810 bytes，多幀） | Explicit VR Little Endian `1.2.840.10008.1.2.1`，NumberOfFrames=3 | 同上（`ct-uncompressed.dcm` 衍生） | 同上 | `tests/fixtures/make-multiframe.py`（pydicom 3.0.2）：同幀複製×3（第 2 幀像素反相以便目視切換）、NumberOfFrames=3、新 SOP Instance UID | ✅ `dcmdump` 確認 (0028,0008)=3 且 TS 不變；供 Viewer 多幀切換驗證 |
| `ct-mpeg2-negative.dcm`（34,264 bytes，負面測試） | MPEG-2 MPML `1.2.840.10008.1.2.4.100`（不支援） | 同上（去識別化基底複本） | 同上 | 複製基底後僅改標 meta (0002,0010)：`dcmodify` 不允許寫 group 0002，故以產生腳本內嵌 python 直接改寫 meta 元素並同步修正 (0002,0000) 群組長度（+4 bytes）。**PixelData 未轉為真正的 MPEG stream**，僅供 parser 分類測試 | ✅ meta bytes 確認 (0002,0010)=`1.2.840.10008.1.2.4.100`；`dcmdump` 辨識為 MPEG2 並因 explicit-length PixelData 拒讀（預期行為，非真實 MPEG 檔）；本專案 parser 預期分類 `unsupported`（video） |

## 待產生／被阻擋（未產出，不得宣稱支援）

Task 8（2026-12-12）已補齊 JPEG-LS near-lossless、JPEG 2000、HTJ2K 全部 fixture 並實測通過（見上表），目前無被阻擋項目。JPEG 2000 Part 2 Multicomponent（`.92`/`.93`）未產出 fixture、未驗證，不宣稱支援。

## 驗證摘要

- 每一份產出檔皆以 `dcmdump` 確認 (0002,0010) 數值 UID 與上表一致，並以腳本檢查全部檔案的 PatientName=`TEST^FIXTURE`、PatientID=`FIXTURE0001`、private 群組（0009/0011/0019/0021 等）0 筆。
- DCMTK 產出的可解碼變體（uncompressed 四種、RLE、JPEG 三種、JPEG-LS Lossless）另以 `dcm2pnm` 實際解碼驗證皆成功輸出 128×128 影像；JPEG-LS Near-lossless、JPEG 2000 兩種、HTJ2K 兩種以 Viewer e2e 矩陣（Cornerstone WASM）解碼通過為準；MPEG-2 負面檔不做解碼驗證（僅驗 meta 改標與 parser 分類）。
- 轉檔工具版本：DCMTK 3.7.0（chocolatey，`dcmdump v3.7.0 2025-12-15`）。
