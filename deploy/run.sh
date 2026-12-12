#!/bin/sh
# 由 host systemd 服務以 current/run.sh 執行（current 為 release 目錄的 symlink）。
# python http.server 只綁 HOST_BIND_IP（host bridge 位址，由 host 私有環境變數提供，
# 值不入版控），僅叢集內 Gateway 可達；未設定即 fail-closed 拒絕啟動。
exec /usr/bin/python3 -m http.server "${PORT:-4325}" --bind "${HOST_BIND_IP:?HOST_BIND_IP 未設定（host 私有環境變數，勿入版控）}" --directory "$(dirname "$0")/dist"
