# 部署（host 靜態 + k8s GoatCounter）

dicom-playground 工具站不進 k8s Deployment，採輕量 host 靜態部署（與實機一致）：

```text
瀏覽器 → DNS → VPS :443
  → Gateway（既有叢集 Gateway 終止 TLS，見 deploy/k8s/httproute.yaml）
  → HTTPRoute dicom-playground（deploy/k8s/httproute.yaml）
  → dicom-playground-host Service + 手動 EndpointSlice（<HOST_BRIDGE_IP>:<HOST_PORT>）
  → host 上的 python http.server（systemd，deploy/run.sh）
       服務 <APP_ROOT>/current/dist（current → releases/<sha>）
部署觸發：GitHub webhook（host 私有自動化，不在本 repo）
  → pull 進 <APP_ROOT>/source → releases/<sha> 建置（pnpm build）
  → 切換 current symlink → 重啟 host 服務
GoatCounter 仍在 k8s（deploy/k8s/goatcounter*.yaml，SQLite PVC，counter.chin0.com）
```

注意：靜態伺服器只綁 host bridge 位址，只有叢集內可達（刻意的安全邊界）；Gateway 掛掉站台也連不上。真實公網/內部 IP 只存 host 私有設定，勿寫入本 repo。

## 前置

1. DNS：`dicom-playground.chin0.com`、`counter.chin0.com` 指向你的 VPS 公網 IP（IP 不記錄於本 repo）。
2. host 側自動化（通用 app 模板 + webhook）為 host 私有建置，不在本 repo：
   - `<APP_ROOT>/{source,releases,current,shared}`
   - host 私有環境檔（勿入版控）：至少含 `HOST_BIND_IP`（host bridge 位址，`deploy/run.sh` 必填，未設定會 fail-closed 拒絕啟動）與 `PORT`，以及建置/健康檢查所需鍵值
   - systemd 服務執行 `current/run.sh`（內容見 `deploy/run.sh`）
3. GoatCounter 第一次啟動後，至 `https://counter.chin0.com` 完成站台建立（admin 帳號）。

## k8s 側套用

```bash
kubectl apply -k deploy/k8s/
```

包含：GoatCounter（Deployment/PVC/Service/Ingress）、host Service、EndpointSlice、HTTPRoute。

套用前處理：`deploy/k8s/host-endpointslice.yaml` 的 address 為 RFC 5737 範例佔位 `192.0.2.1`，請改為你的 host bridge 位址，本機修改即可，**真實 IP 勿 commit 進 repo**（建議放 repo 外的私有 kustomize patch 覆寫）。

## 驗證清單

- [ ] `curl -I https://dicom-playground.chin0.com/cs-wasm/charlswasm_decode.wasm` 回 `application/wasm`
- [ ] 五條路由皆 200；各工具開範例/上傳檔可顯示
- [ ] GoatCounter 儀表板看得到 pageview 與 `/event/...` 事件
- [ ] 確認無 COOP/COEP 標頭（Q8 結論：不設定，見 spec Decisions）

## 更新

push 到 main 後 webhook 自動 pull/build/切 release/重啟 host 服務；
建置需帶 `PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count`（寫在 host 私有 BUILD_CMD，勿入版控）。

## 已棄用

先前版本的 k8s `Deployment`（dicom site 容器版）、自寫的 node 靜態伺服器與 webhook 皆已移除，
改用上述 host 通用自動化；GoatCounter 保留在 k8s。
