# 測試影像來源（Test Fixtures Wiki）

> 規則（定案 Q2）：每一份測試 DICOM 都必須在下表登記來源。未登記來源的影像不得加入 repo 或對外宣稱。
> 策略：單一去識別化基底影像 + 本機轉檔產生各 transfer syntax 變體；HTJ2K 依 Q5 以 OpenJPH encoder 本機產生。
> 登記欄位：基底出處、授權、轉檔工具與參數、產出後驗證結果（Viewer 顯示／解碼正確性）。

## Fixtures

| 檔名 | Transfer Syntax | 基底來源 | 授權 | 轉檔工具與參數 | 驗證結果 |
|---|---|---|---|---|---|
| （待產生） | Uncompressed（Explicit VR LE 等） | 待找：單一去識別化基底影像 | 待確認 |  |  |
| （待產生） | RLE Lossless | 同上基底 | 待確認 | 待定（本機轉檔工具） |  |
| （待產生） | JPEG Baseline / Extended | 同上基底 | 待確認 | 待定 |  |
| （待產生） | JPEG Lossless | 同上基底 | 待確認 | 待定 |  |
| （待產生） | JPEG-LS | 同上基底 | 待確認 | 待定 |  |
| （待產生） | JPEG 2000 | 同上基底 | 待確認 | 待定 |  |
| （待產生） | HTJ2K | 同上基底 | 待確認 | OpenJPH encoder（Q5 條件式驗證用） | 待實測，通過才宣稱支援 |
| （待產生，負面測試） | MPEG-2（不支援） | 同上基底或公開範例 | 待確認 | 待定 | 驗證錯誤訊息顯示原因與 UID |
