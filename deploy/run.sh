#!/bin/sh
# 與 VPS /srv/apps/dicom-playground/shared/run.sh 相同（systemd app@ 模板以
# /srv/apps/%i/current/run.sh 執行，current 為 release 目錄的 symlink）。
# python http.server 只綁 cni0 bridge 位址 10.42.0.1，僅叢集內 Traefik 可達。
exec /usr/bin/python3 -m http.server "${PORT:-4325}" --bind 10.42.0.1 --directory "$(dirname "$0")/dist"
