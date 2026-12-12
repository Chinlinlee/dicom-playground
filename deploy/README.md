# 部署（VPS k3s）

工具站為純靜態：Docker image 內含 Astro `dist/` + nginx（`Dockerfile`），
k3s 以 `imagePullPolicy: Never` 載入本機 image。GoatCounter 為單容器 + SQLite PVC。

## 前置

1. DNS：`dicom-playground.chin0.com` 與 `counter.chin0.com` 的 A/CNAME 指向 VPS。
   （目前 `dicom-playground.chin0.com` 尚為 Porkbun 停放 CNAME，未指向 VPS。）
2. k3s 需有 traefik ingress 與 cert-manager（cluster-issuer 名稱預設 `letsencrypt-prod`，
   若叢集不同請改 `deploy/k8s/*ingress.yaml` 的 annotation）。
3. GoatCounter 第一次啟動後，至 `https://counter.chin0.com` 完成站台建立（admin 帳號）。

## 建置與匯入 image（在 VPS 上）

```bash
# 同步原始碼到 VPS 後，在 repo 根目錄：
docker build \
  --build-arg PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count \
  -t dicom-playground:latest .

docker save dicom-playground:latest | sudo k3s ctr -n k3s.io images import -
```

備註：未宣告 `PUBLIC_GOATCOUNTER_URL` 時站台不載入分析腳本（本機 dev 預設如此）。

## 套用 manifests

```bash
kubectl apply -k deploy/k8s/
kubectl -n dicom-playground get pods,ingress
```

## 驗證清單

- [ ] `curl -I https://dicom-playground.chin0.com/cs-wasm/charlswasm_decode.wasm`
  回 `Content-type: application/wasm`
- [ ] 五條路由（`/`、`/viewer`、`/tags`、`/snap`、`/faker`）皆 200 且 HTML 含各自 title
- [ ] 各工具開範例/上傳檔可顯示；GoatCounter 儀表板看得到 pageview 與 `/event/...` 事件
- [ ] 確認無 COOP/COEP 標頭（Q8 結論：不設定，見 spec Decisions）

## 更新流程

```bash
git pull
docker build --build-arg PUBLIC_GOATCOUNTER_URL=https://counter.chin0.com/count -t dicom-playground:latest .
docker save dicom-playground:latest | sudo k3s ctr -n k3s.io images import -
kubectl -n dicom-playground rollout restart deployment/dicom-playground
```
