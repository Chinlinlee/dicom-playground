# 部署（VPS host 靜態 + k3s GoatCounter）

dicom-playground 工具站不進 k8s Deployment，採輕量 host 靜態部署：

```text
GitHub push → webhook (deploy/webhook.mjs)
  → git pull + pnpm install + pnpm build
  → systemctl restart dicom-playground（deploy/server.mjs，bind 127.0.0.1:4323，服務 dist/）
Traefik HTTPRoute（deploy/k8s/httproute.yaml）把 dicom-playground.chin0.com 轉發到 host service
GoatCounter 仍在 k8s（deploy/k8s/goatcounter*.yaml，SQLite PVC）
```

## 前置

1. DNS：`dicom-playground.chin0.com`、`counter.chin0.com` 指向 VPS（139.99.45.209）。
2. VPS 需有 Node 24、pnpm、git、sudo systemctl 重啟權限（webhook 用 `sudo -n systemctl restart dicom-playground`，需在 sudoers 中僅放行此命令）。
3. GoatCounter 第一次啟動後，至 `https://counter.chin0.com` 完成站台建立（admin 帳號）。

## 首次安裝（VPS 上）

```bash
sudo mkdir -p /opt/dicom-playground && sudo chown "$USER" /opt/dicom-playground
git clone <repo> /opt/dicom-playground
cd /opt/dicom-playground
pnpm install --frozen-lockfile
PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count pnpm run build

sudo cp deploy/dicom-playground.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dicom-playground

# webhook（選配；與網站同機不同 port，僅 localhost，由其他反代/排程觸發）
WEBHOOK_SECRET=<secret> REPO_DIR=/opt/dicom-playground node deploy/webhook.mjs

# k8s 側：GoatCounter + host service + HTTPRoute
kubectl apply -k deploy/k8s/
```

> Gateway 的 name/namespace、`httproute.yaml` parentRefs 依叢集實際 Gateway API 設定調整；
> host service 以 Endpoints 指向 127.0.0.1:4323（單節點 k3s）。

## 驗證清單

- [ ] `curl -I https://dicom-playground.chin0.com/cs-wasm/charlswasm_decode.wasm` 回 `application/wasm`
- [ ] 五條路由皆 200；各工具開範例/上傳檔可顯示
- [ ] GoatCounter 儀表板看得到 pageview 與 `/event/...` 事件
- [ ] 確認無 COOP/COEP 標頭（Q8 結論：不設定，見 spec Decisions）

## 更新

push 到 GitHub 後 webhook 自動 pull/build/restart；或手動：

```bash
cd /opt/dicom-playground
git pull --ff-only && pnpm install --frozen-lockfile
PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count pnpm run build
sudo systemctl restart dicom-playground
```

## 已棄用

先前版本的 k8s `Deployment`（dicom site 容器）已移除，改為上述 host 靜態；GoatCounter 不受影響。
