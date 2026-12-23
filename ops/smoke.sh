#!/usr/bin/env bash
# Kiểm chứng compose.prod.yaml, ops/deploy.sh và cấu hình Nginx trên máy có Docker (local hoặc CI), không cần VPS.
# Nginx chạy trong container dùng network của host nên đi đúng đường như Nginx cài trên VPS; chứng chỉ tự ký.
#   ops/smoke.sh <api image:tag> <web image:tag> <media image:tag>
# ClamAV không bật ở đây (tải mẫu virus và ~1,5 GB RAM). Tự dọn container, volume, network khi xong.
set -euo pipefail
export MSYS_NO_PATHCONV=1
api=$1; web=$2; media=$3
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
project=apc-o4-smoke
tag=smoke-1
host_path() { command -v cygpath > /dev/null && cygpath -m "$1" || echo "$1"; }
in_net() { docker run --rm --network host --entrypoint "" -i nginx:1.24-alpine "$@"; }

cleanup() {
  [ "${KEEP:-}" = 1 ] && { echo "Giữ lại: $work"; return; }
  docker rm -f "$project-nginx" > /dev/null 2>&1 || true
  (cd "$work/base" && IMAGE_TAG=$tag $compose_cmd -f compose.prod.yaml down -v --remove-orphans > /dev/null 2>&1) || true
  docker rmi "$project-api:smoke-1" "$project-api:smoke-2" "$project-api:smoke-bad" "$project-web:smoke-1" "$project-web:smoke-2" "$project-web:smoke-bad" "$project-media:smoke-1" "$project-media:smoke-2" > /dev/null 2>&1 || true
  rm -rf "$work"
}
docker compose version > /dev/null 2>&1 && compose_cmd="docker compose" || compose_cmd=docker-compose
trap cleanup EXIT

pass=0
ok() { pass=$((pass + 1)); echo "  ok  $1"; }
fail() { echo "  SAI $1" >&2; exit 1; }
has() { grep -qiE "$2" <<< "$1" && ok "$3" || { echo "$1" >&2; fail "$3"; }; }

mkdir -p "$work/base" "$work/certs/live/portal.test" "$work/nginx/conf.d" "$work/nginx/snippets"
cp "$root/compose.prod.yaml" "$root/ops/deploy.sh" "$work/base/"
if [ -f "$root/apps/web/public/maintenance.html" ]; then cp "$root/apps/web/public/maintenance.html" "$work/base/"
else echo '<!doctype html><title>Bảo trì</title><h1>Đang bảo trì</h1>' > "$work/base/maintenance.html"; fi
sed -e "s/^COMPOSE_PROJECT_NAME=.*/COMPOSE_PROJECT_NAME=$project/" \
  -e "s/^API_IMAGE=.*/API_IMAGE=$project-api/" -e "s/^WEB_IMAGE=.*/WEB_IMAGE=$project-web/" \
  -e "s/^MEDIA_IMAGE=.*/MEDIA_IMAGE=$project-media/" \
  -e 's/^WEB_PORT=.*/WEB_PORT=18180/' -e 's/^API_PORT=.*/API_PORT=13100/' -e 's/172\.30\.10\./172.30.99./g' \
  -e 's|^WEB_URL=.*|WEB_URL=https://portal.test|' -e 's/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=smoke_only/' \
  -e 's/^S3_\(ACCESS\|SECRET\)_KEY=.*/S3_\1_KEY=smoke_only/' -e 's/^S3_BUCKET=.*/S3_BUCKET=smoke/' -e "s/^TOTP_ENCRYPTION_KEY=.*/TOTP_ENCRYPTION_KEY=$(printf 'ab%.0s' $(seq 32))/" "$root/ops/env.example" > "$work/base/.env"
printf 'BACKUP_STATUS_VOLUME=%s\n' "$project-backup-status" >> "$work/base/.env"
printf 'LOG_DRIVER=%s\nALLOW_SEED=true\nSEED_PASSWORD=smoke_seed_only\nSEED_TOTP_SECRET=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP\n' \
  "${LOG_DRIVER:-json-file}" >> "$work/base/.env"
for t in smoke-1 smoke-2; do docker tag "$api" "$project-api:$t"; docker tag "$web" "$project-web:$t"; docker tag "$media" "$project-media:$t"; done
# Bản hỏng: container API thoát ngay khi khởi động.
printf 'FROM %s\nCMD ["node","-e","process.exit(1)"]\n' "$api" | docker build -q -t "$project-api:smoke-bad" - > /dev/null
docker tag "$web" "$project-web:smoke-bad"
export SKIP_PULL=1 SKIP_CLAMAV=1
# Git Bash trên Windows không có flock.
command -v flock > /dev/null || { flock() { :; }; export -f flock; }

echo "== Triển khai, migration, seed"
bash "$work/base/deploy.sh" deploy smoke-1 smoke > "$work/log" 2>&1 || { cat "$work/log"; fail "deploy smoke-1"; }
ok "deploy: database trống -> migrate -> healthy"
db() { docker exec "$project-postgres-1" psql -U apc -d apc_portal -Atc "$1" | tr -d '\r'; }
docker exec "$project-api-1" node dist/db/seed.js > "$work/log" 2>&1 || { cat "$work/log"; fail "seed"; }
[ "$(db 'select count(*) from users')" -gt 0 ] && ok "seed chạy trong image API"
# Không có terminal tương tác thì bootstrap từ chối chạy (thoát khác 0): chỉ cần thấy đúng thông báo của lệnh.
boot=$(docker exec "$project-api-1" node dist/scripts/bootstrap.js --help 2>&1 || true)
has "$boot" 'bootstrap|terminal|board' "lệnh bootstrap có trong image API"
[ "$(db "select count(*) from audit_logs where action='system.deploy' and category='OPERATIONS' and \"targetId\"='smoke-1'")" = 1 ] &&
  ok "nhật ký OPERATIONS có lượt triển khai" || fail "nhật ký triển khai"

echo "== Cô lập"
[ -z "$(docker port "$project-postgres-1")" ] && ok "PostgreSQL không mở cổng" || fail "PostgreSQL mở cổng"
[ "$(docker port "$project-api-1" | grep -vc '127.0.0.1')" = 0 ] && ok "API chỉ nghe 127.0.0.1" || fail "API mở cổng ra ngoài"
grep -A22 '^  clamav:' "$root/compose.prod.yaml" | grep -q 'ports:' && fail "ClamAV mở cổng" || ok "ClamAV không khai báo cổng"
[ -z "$(docker port "$project-media-1")" ] && ok "dịch vụ ảnh không mở cổng" || fail "dịch vụ ảnh mở cổng"
media_status=$(docker exec "$project-api-1" wget -qO- http://media:8080/health || true)
has "$media_status" '"status":"ok"' "API gọi được dịch vụ ảnh"

echo "== Nginx"
(cd "$work/certs/live/portal.test" && openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=portal.test \
  -addext subjectAltName=DNS:portal.test -keyout privkey.pem -out fullchain.pem 2> /dev/null)
cp "$root/ops/nginx/apc-http.conf" "$work/nginx/conf.d/"
cp "$root/ops/nginx/apc-headers.conf" "$work/nginx/snippets/"
sh "$root/ops/nginx/render.sh" portal.test /srv/apc 18180 13100 > "$work/nginx/conf.d/portal.conf"
# Máy CI có lúc đã bị chương trình khác giữ cổng 443: Nginx nghe cổng riêng, curl vẫn gọi đúng địa chỉ thật.
sed -i -E 's/listen 80\b/listen 18080/; s/listen 443\b/listen 18443/' "$work"/nginx/conf.d/*.conf
at() { echo "--connect-to portal.test:443:$1:18443 --connect-to portal.test:80:$1:18080"; }
w=$(host_path "$work")
docker run -d --name "$project-nginx" --network host -v "$w/nginx/conf.d:/etc/nginx/conf.d:ro" \
  -v "$w/nginx/snippets:/etc/nginx/snippets:ro" -v "$w/certs:/etc/letsencrypt:ro" -v "$w/base:/srv/apc:ro" nginx:1.24-alpine > /dev/null
# Chờ Nginx nhận kết nối: máy CI bận thì vài giây cố định không đủ.
for _ in $(seq 30); do in_net curl -s -o /dev/null --max-time 2 $(at 127.0.0.1) http://portal.test/ && break; sleep 1; done
docker exec "$project-nginx" nginx -t > "$work/log" 2>&1 && ok "nginx -t" || { docker logs "$project-nginx"; fail "nginx -t"; }
req() { in_net curl -sk --max-time 10 $(at 127.0.0.1) "$@" | tr -d '\r'; }

has "$(req -I 'http://portal.test/news?x=1')" 'location: https://portal.test/news\?x=1' "http chuyển sang https, giữ đường dẫn"
home=$(req -i https://portal.test/news)
has "$home" '^HTTP/2 200' "trang con trả index.html"
check_headers() {
  for h in 'strict-transport-security: max-age=' 'content-security-policy: .*frame-ancestors' 'x-content-type-options: nosniff' \
    'x-frame-options: sameorigin' 'referrer-policy: ' 'x-request-id: [0-9a-f]{32}'; do has "$1" "^$h" "$2 có ${h%%:*}"; done
}
check_headers "$home" "web"
health=$(req -i https://portal.test/api/health)
has "$health" '"status":"ok"' "/api/health tới API"
check_headers "$health" "API"
[ "$(grep -ci '^x-request-id' <<< "$health")" = 1 ] && ok "x-request-id không lặp" || fail "x-request-id bị lặp"
has "$(req -o /dev/null -w '%{http_code}' https://portal.test/assets/khong-co.js)" 404 "tài nguyên thiếu trả 404"
in_net curl -sk --max-time 5 https://127.0.0.1/ > /dev/null && fail "gọi thẳng bằng IP vẫn được" || ok "gọi thẳng bằng IP bị từ chối"
# Chỉ có sau khi C6 merge: API nhận lại đúng mã của Nginx, sitemap và robots được chuyển hướng nội bộ.
if [ -d "$root/apps/api/src/modules/seo" ]; then
  has "$(req https://portal.test/robots.txt)" 'user-agent' "/robots.txt tới API"
  has "$(req https://portal.test/sitemap.xml)" '<urlset' "/sitemap.xml tới API"
  id=$(grep -i '^x-request-id' <<< "$health" | awk '{print $2}')
  docker logs "$project-api-1" > "$work/log" 2>&1
  grep -q "$id" "$work/log" && ok "log API dùng đúng x-request-id của Nginx" || fail "log API khác mã của Nginx"
fi

echo "== Thẻ xem trước link"
event=$(req 'https://portal.test/events/event-upcoming?x=1')
has "$event" 'og:title" content="Workshop sắp diễn ra' "trang sự kiện có sẵn tên buổi trong HTML"
has "$event" 'og:url" content="https://portal.test/events/event-upcoming"' "thẻ mang đúng địa chỉ trang"
has "$event" '<div id="root">' "phần còn lại của trang còn nguyên"
has "$(req https://portal.test/portal/profile)" 'og:site_name' "trang khác có thẻ chung"
docker logs "$project-api-1" 2>&1 | grep -q 'page-head?path=/portal' && fail "đường dẫn riêng lọt vào log API" || ok "chỉ đường dẫn công khai tới API"
docker pause "$project-api-1" > /dev/null
paused=$(req -i https://portal.test/events/event-upcoming)
docker unpause "$project-api-1" > /dev/null
has "$paused" '^HTTP/2 200' "API đứng thì trang vẫn mở"
grep -qE 'og:|error occurred' <<< "$paused" && fail "API đứng mà HTML lẫn chữ lạ" || ok "API đứng thì chỉ thiếu thẻ"

echo "== IP thật và giới hạn theo IP"
# Hai máy khách là hai container có IP khác nhau trong mạng bridge, gọi Nginx qua gateway.
gateway=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')
docker run -d --rm --name "$project-c1" nginx:1.24-alpine > /dev/null; docker run -d --rm --name "$project-c2" nginx:1.24-alpine > /dev/null
ip1=$(docker inspect -f '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$project-c1")
login='for i in $(seq '"%s"'); do curl -sk -o /dev/null -w "%%{http_code}\n" '"$(at "$gateway")"' -H "Origin: https://portal.test" -H "X-Forwarded-For: 10.9.8.$i" -H "Content-Type: application/json" -d "%s" https://portal.test/api/auth/login; done'
attack=$(docker exec "$project-c1" sh -c "$(printf "$login" 21 '{}')" | tr -d '\r')
other=$(docker exec "$project-c2" sh -c "$(printf "$login" 1 '{}')" | tr -d '\r')
good=$(docker exec "$project-c2" sh -c "$(printf "$login" 1 '{\"username\":\"member.a\",\"password\":\"smoke_seed_only\"}')" | tr -d '\r')
ip2=$(docker inspect -f '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$project-c2")
docker rm -f "$project-c1" "$project-c2" > /dev/null
[ "$(tail -1 <<< "$attack")" = 429 ] && ok "máy $ip1 nhận 429 ở lượt 21 dù giả X-Forwarded-For" || { echo "$attack" >&2; fail "không bị 429"; }
[ "$other" = 422 ] && ok "máy khác không bị ảnh hưởng" || fail "máy khác nhận $other"
[ "$good" = 200 ] && ok "máy khác vẫn đăng nhập được" || fail "đăng nhập trả $good"
saved=$(db 'select "ipAddress" from sessions order by "createdAt" desc limit 1')
[ "$saved" = "$ip2" ] && ok "sessions.ipAddress là IP máy khách ($saved)" || fail "sessions.ipAddress = $saved, cần $ip2"

echo "== Bảo trì"
touch "$work/base/maintenance.on"
for p in / /news /api/health /robots.txt /assets/khong-co.js; do
  has "$(req -i "https://portal.test$p")" '^HTTP/2 503' "bảo trì: $p trả 503"
done
page=$(req -i https://portal.test/)
has "$page" 'bảo trì' "thân phản hồi là trang bảo trì"
check_headers "$page" "trang bảo trì"
rm "$work/base/maintenance.on"
has "$(req -i https://portal.test/api/health)" '^HTTP/2 200' "tắt bảo trì thì trở lại bình thường"

echo "== Rollback"
bash "$work/base/deploy.sh" deploy smoke-2 smoke > "$work/log" 2>&1 || { cat "$work/log"; fail "deploy smoke-2"; }
running() { docker inspect -f '{{.Config.Image}}' "$project-api-1"; }
[ "$(running)" = "$project-api:smoke-2" ] && ok "nâng lên smoke-2"
bash "$work/base/deploy.sh" rollback smoke > "$work/log" 2>&1 || { cat "$work/log"; fail rollback; }
[ "$(running)" = "$project-api:smoke-1" ] && ok "rollback tay về smoke-1" || fail "rollback tay"
if bash "$work/base/deploy.sh" deploy smoke-bad smoke > "$work/log" 2>&1; then fail "bản hỏng lại báo thành công"; fi
[ "$(running)" = "$project-api:smoke-1" ] && [ "$(cat "$work/base/current-tag")" = smoke-1 ] &&
  ok "bản hỏng: mã thoát khác 0 và tự quay lại smoke-1" || { cat "$work/log"; fail "tự rollback"; }
has "$(req https://portal.test/api/health)" '"status":"ok"' "sau tự rollback vẫn phục vụ"
db "insert into _prisma_migrations(id,checksum,migration_name,finished_at,applied_steps_count) values('x','x','99999999999999_moi_hon',now(),1)" > /dev/null
if bash "$work/base/deploy.sh" rollback smoke > "$work/log" 2>&1; then fail "rollback qua schema mới hơn mà không chặn"; fi
has "$(cat "$work/log")" '99999999999999_moi_hon' "rollback dừng khi schema mới hơn image"

echo "Đạt $pass kiểm tra."
