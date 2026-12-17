#!/usr/bin/env bash
# Phần chung của hai workflow triển khai: chạy trên GitHub runner, gọi ops/deploy.sh trên VPS qua SSH.
# Biến môi trường: TAG, BASE_DIR, VPS_HOST, VPS_USER, VPS_SSH_KEY, VPS_KNOWN_HOSTS, GHCR_TOKEN, GHCR_USER,
#                  DO_FIREWALL_TOKEN, DO_FIREWALL_ID (mở SSH tạm cho đúng IP của runner, xong thì đóng).
set -euo pipefail

missing=()
for name in VPS_HOST VPS_USER VPS_SSH_KEY VPS_KNOWN_HOSTS DO_FIREWALL_TOKEN DO_FIREWALL_ID; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "::error::Chưa cấu hình secrets cho environment này: ${missing[*]}. Xem docs/ops/deploy.md mục Secrets. Không triển khai gì."
  exit 1
fi
[[ $TAG =~ ^[0-9a-f]{40}$ ]] || { echo "::error::Tag phải là SHA commit đủ 40 ký tự."; exit 1; }
[[ $GHCR_USER =~ ^[A-Za-z0-9-]+(\[bot\])?$ ]] || { echo "::error::Tên người chạy không hợp lệ."; exit 1; }

work=$(mktemp -d)
ip=$(curl -fsS --max-time 10 https://api.ipify.org)
[[ $ip =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo "::error::Không xác định được IP của runner."; exit 1; }
firewall() {
  curl -fsS --max-time 20 -o /dev/null -X "$1" "https://api.digitalocean.com/v2/firewalls/$DO_FIREWALL_ID/rules" \
    -H "Authorization: Bearer $DO_FIREWALL_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"inbound_rules\":[{\"protocol\":\"tcp\",\"ports\":\"22\",\"sources\":{\"addresses\":[\"$ip/32\"]}}]}"
}
cleanup() {
  firewall DELETE || echo "::error::Chưa gỡ được luật SSH tạm của runner khỏi tường lửa, gỡ tay ngay (docs/ops/deploy.md)."
  rm -rf "$work"
}
trap cleanup EXIT
firewall POST

(umask 077; printf '%s\n' "$VPS_SSH_KEY" > "$work/key"; printf '%s\n' "$VPS_KNOWN_HOSTS" > "$work/known_hosts")
options=(-i "$work/key" -o "UserKnownHostsFile=$work/known_hosts" -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20 -o ConnectionAttempts=6)

scp "${options[@]}" compose.prod.yaml ops/deploy.sh apps/web/public/maintenance.html "$VPS_USER@$VPS_HOST:$BASE_DIR/"
# Token đăng nhập registry là token tạm của lượt chạy này, đi qua stdin và không lưu lại trên VPS.
ssh "${options[@]}" "$VPS_USER@$VPS_HOST" "
  set -eu
  export DOCKER_CONFIG=\$(mktemp -d)
  trap 'rm -rf \"\$DOCKER_CONFIG\"' EXIT
  [ -d \"\$HOME/.docker/cli-plugins\" ] && ln -s \"\$HOME/.docker/cli-plugins\" \"\$DOCKER_CONFIG/cli-plugins\"
  docker login ghcr.io -u '$GHCR_USER' --password-stdin > /dev/null 2>&1
  bash '$BASE_DIR/deploy.sh' deploy '$TAG' '$GHCR_USER'
" <<< "$GHCR_TOKEN"
