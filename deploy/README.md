# 部署（VPS host 靜態 + k3s GoatCounter）

dicom-playground 工具站不進 k8s Deployment，採輕量 host 靜態部署（與實機一致）：

```text
瀏覽器 → Cloudflare → VPS 公網 IP:443
  → Traefik Gateway「main」（default namespace，終止 TLS）
  → HTTPRoute dicom-playground（default namespace，deploy/k8s/httproute.yaml）
  → dicom-playground-host Service + 手動 EndpointSlice（10.42.0.1:4325）
  → host 上的 python http.server（systemd app@dicom-playground，deploy/run.sh）
       服務 /srv/apps/dicom-playground/current/dist（current → releases/<sha>）
部署觸發：GitHub webhook → webhook-deploy（bind 10.42.0.1:9000）
  → pull 進 /srv/apps/dicom-playground/source → releases/<sha> 建置（pnpm build）
  → 切換 current symlink → systemctl restart app@dicom-playground
GoatCounter 仍在 k8s（deploy/k8s/goatcounter*.yaml，SQLite PVC，counter.chin0.com）
```

注意：綁 `10.42.0.1` 只有叢集內可達（刻意的安全邊界）；k3s/Traefik 掛掉站台也連不上。

## 前置

1. DNS（Cloudflare）：`dicom-playground.chin0.com`、`counter.chin0.com` 指向 VPS（139.99.45.209）。
2. host 側自動化（通用 app@ 模板 + webhook-deploy）已在 VPS 上建置：
   - `/srv/apps/dicom-playground/{source,releases,current,shared}`
   - `shared/.env`：BRANCH / MODE / BUILD_CMD / HEALTHCHECK_URL / SERVICE_NAME
   - systemd `app@dicom-playground.service` 執行 `current/run.sh`（內容見 `deploy/run.sh`）
3. GoatCounter 第一次啟動後，至 `https://counter.chin0.com` 完成站台建立（admin 帳號）。

## k8s 側套用

```bash
kubectl apply -k deploy/k8s/
```

包含：GoatCounter（Deployment/PVC/Service/Ingress）、host Service、EndpointSlice、HTTPRoute。

## 驗證清單

- [ ] `curl -I https://dicom-playground.chin0.com/cs-wasm/charlswasm_decode.wasm` 回 `application/wasm`
- [ ] 五條路由皆 200；各工具開範例/上傳檔可顯示
- [ ] GoatCounter 儀表板看得到 pageview 與 `/event/...` 事件
- [ ] 確認無 COOP/COEP 標頭（Q8 結論：不設定，見 spec Decisions）

## 更新

push 到 main 後 webhook 自動 pull/build/切 release/restart `app@dicom-playground`；
建置需帶 `PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count`（寫在 host 的 BUILD_CMD）。

## 已棄用

先前版本的 k8s `Deployment`（dicom site 容器版）、自寫的 node 靜態伺服器與 webhook 皆已移除，
改用上述 host 通用自動化；GoatCounter 保留在 k8s。
