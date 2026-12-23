#!/usr/bin/env bash
# Triển khai hoặc quay lại một tag image đã có trên registry. Chạy trên VPS, trong thư mục có .env và compose.prod.yaml
# (production: /srv/apc, staging: /srv/apc-staging). Runbook: docs/ops/deploy.md, docs/ops/rollback.md.
#
#   ./deploy.sh deploy <tag> [người triển khai]
#   ./deploy.sh rollback [--schema-checked] [người triển khai]
#
# Mã thoát: 0 thành công · 1 thất bại (đã quay lại bản trước nếu có) · 2 gọi sai.
set -euo pipefail
cd "$(dirname "$0")"

die() { echo "LỖI: $1" >&2; exit "${2:-1}"; }
[ -f .env ] || die "Thiếu .env trong $PWD" 2
exec 9> .deploy.lock
flock -n 9 || die "Đang có lượt triển khai khác chạy"

env_value() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '"' || true; }
read_tag() { [ -f "$1" ] && cat "$1" || true; }
if docker compose version > /dev/null 2>&1; then compose_bin=(docker compose); else compose_bin=(docker-compose); fi
compose() { IMAGE_TAG="$1" "${compose_bin[@]}" -f compose.prod.yaml "${@:2}"; }

current=$(read_tag current-tag)
previous=$(read_tag previous-tag)

# Chờ container api và web healthy, rồi gọi một route có đọc database qua đúng đường Nginx sẽ dùng.
healthy() {
  # ClamAV khởi động vài phút nên không chờ; tệp tải lên trong lúc đó giữ PENDING và được quét lại.
  [ "${SKIP_CLAMAV:-}" = 1 ] || compose "$1" up -d clamav || return 1
  # Thiếu dịch vụ ảnh thì API vẫn chạy (lưu ảnh nguyên bản); bản cũ hơn dịch vụ này còn không có image để kéo.
  compose "$1" up -d --wait --wait-timeout 60 media || echo "CẢNH BÁO: dịch vụ ảnh chưa chạy, ảnh tải lên sẽ được lưu nguyên bản." >&2
  compose "$1" up -d --wait --wait-timeout 120 web api || return 1
  curl -fsS --max-time 10 -o /dev/null "http://127.0.0.1:$(env_value API_PORT)/public/events?pageSize=1" || return 1
  curl -fsS --max-time 10 -o /dev/null "http://127.0.0.1:$(env_value WEB_PORT)/" || return 1
}

# Nhật ký OPERATIONS trong database. Lỗi ở đây không được làm hỏng lượt triển khai.
record() { # tag action kết-quả người
  compose "$1" exec -T api node dist/scripts/recordOperation.js "$2" "$3" "$1" "$4" ||
    echo "CẢNH BÁO: chưa ghi được nhật ký vào database (xem log GitHub Actions)." >&2
}

log() { echo "$(date -u +%FT%TZ) $*" | tee -a deploy.log; }

# Migration đã có trong database nhưng image này không biết: schema mới hơn code.
unknown_migrations() {
  comm -13 \
    <(compose "$1" run --rm --no-deps -T api ls src/db/migrations 2> /dev/null | tr -d '\r' | sort) \
    <(compose "$1" exec -T postgres psql -U apc -d apc_portal -Atc \
      'select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null' | tr -d '\r' | sort)
}

case "${1:-}" in
  deploy)
    tag=${2:-}; by=${3:-$(id -un)}
    [[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "Tag không hợp lệ" 2
    [ "${SKIP_PULL:-}" = 1 ] || compose "$tag" pull --quiet web api
    [ "${SKIP_PULL:-}" = 1 ] || compose "$tag" pull --quiet media || echo "CẢNH BÁO: không kéo được image dịch vụ ảnh." >&2
    compose "$tag" up -d --wait --wait-timeout 120 postgres

    if ! status=$(compose "$tag" run --rm -T api node_modules/.bin/prisma migrate status 2>&1); then
      echo "$status"
      # Có migration chờ chạy: chụp database trước để còn đường lùi (PRD §11 mục 10). Chỉ giữ bản gần nhất.
      (umask 077; compose "$tag" exec -T postgres pg_dump -U apc -Fc apc_portal > pre-migrate.dump.tmp)
      mv pre-migrate.dump.tmp pre-migrate.dump
      log "pre-migrate.dump tag=$tag"
      compose "$tag" run --rm -T api node_modules/.bin/prisma migrate deploy 2>&1 | tee -a deploy.log ||
        { log "migrate tag=$tag by=$by FAILURE"; die "Migration lỗi; ứng dụng vẫn chạy bản ${current:-chưa có}. Xem docs/ops/rollback.md"; }
    fi

    if healthy "$tag"; then
      [ "$current" = "$tag" ] || { echo "$current" > previous-tag; echo "$tag" > current-tag; }
      log "deploy tag=$tag previous=${current:-none} by=$by SUCCESS"
      record "$tag" deploy SUCCESS "$by"
      exit 0
    fi

    compose "$tag" logs --tail 80 api web media || true
    log "deploy tag=$tag by=$by FAILURE"
    if [ -n "$current" ] && [ "$current" != "$tag" ]; then
      healthy "$current" || die "Bản $tag lỗi và quay lại $current cũng lỗi: bật bảo trì ngay (docs/ops/maintenance.md)"
      log "auto-rollback tag=$current from=$tag by=$by SUCCESS"
      record "$current" rollback SUCCESS "$by"
      extra=$(unknown_migrations "$current")
      [ -z "$extra" ] || echo "CẢNH BÁO: database đang có migration mới hơn bản $current: $extra" >&2
      die "Health check bản $tag lỗi; đã quay lại $current"
    fi
    compose "$tag" stop web api
    die "Health check bản $tag lỗi và không có bản trước để quay lại"
    ;;

  rollback)
    shift
    checked=; [ "${1:-}" = --schema-checked ] && { checked=1; shift; }
    by=${1:-$(id -un)}
    [ -n "$previous" ] || die "Không có bản trước (previous-tag trống)"
    extra=$(unknown_migrations "$previous")
    if [ -n "$extra" ] && [ -z "$checked" ]; then
      echo "Database có migration mà bản $previous chưa biết:" >&2
      echo "$extra" >&2
      die "Kiểm tra tương thích theo docs/ops/rollback.md rồi chạy lại với --schema-checked"
    fi
    healthy "$previous" || { log "rollback tag=$previous by=$by FAILURE"; die "Bản $previous không qua health check"; }
    echo "$previous" > current-tag
    echo "$current" > previous-tag
    log "rollback tag=$previous from=$current by=$by SUCCESS"
    record "$previous" rollback SUCCESS "$by"
    ;;

  *) die "Dùng: $0 deploy <tag> [người] | rollback [--schema-checked] [người]" 2 ;;
esac
