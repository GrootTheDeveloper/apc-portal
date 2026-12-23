#!/usr/bin/env bash
# Khôi phục (FLOW-23) vào database và bucket TRỐNG. Dùng: restore.sh <latest|apc-YYYYMMDDTHHMMSSZ>
# Các bước quanh lệnh này (bảo trì, thu hồi phiên, smoke test): docs/ops/restore.md.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
. ./common.sh

name="${1:-}"
need RESTORE_DATABASE_URL RESTORE_S3_ENDPOINT RESTORE_S3_ACCESS_KEY RESTORE_S3_SECRET_KEY RESTORE_S3_BUCKET \
  AGE_IDENTITY_FILE BACKUP_S3_ENDPOINT BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY BACKUP_S3_BUCKET
remote DST "$BACKUP_S3_ENDPOINT" "$BACKUP_S3_ACCESS_KEY" "$BACKUP_S3_SECRET_KEY"
remote NEW "$RESTORE_S3_ENDPOINT" "$RESTORE_S3_ACCESS_KEY" "$RESTORE_S3_SECRET_KEY"
dst="DST:$BACKUP_S3_BUCKET"
new="NEW:$RESTORE_S3_BUCKET"
pg_env "$RESTORE_DATABASE_URL"

if [[ "$name" == latest ]]; then
  name="$(rclone lsf --files-only "$dst" --include '/apc-*.sha256' | sed 's/\.sha256$//' | sort | tail -n 1)"
fi
[[ "$name" =~ ^apc-[0-9]{8}T[0-9]{6}Z$ ]] || fail 'dùng: restore.sh <latest|apc-YYYYMMDDTHHMMSSZ> (hoặc kho chưa có bản đã xác minh)'

# Không bao giờ ghi đè: đích phải trống.
[[ "$(sql "select count(*) from pg_tables where schemaname = 'public'")" == 0 ]] || fail 'database đích không trống'
existing="$(rclone lsf "$new" --max-depth 1)" || fail 'không đọc được bucket đích (đã tạo chưa?)'
[[ -z "$existing" ]] || fail 'bucket đích không trống'

work="$(mktemp -d "${WORK_DIR:-/work}/restore.XXXXXX")"
trap 'rm -rf -- "${work:?}"' EXIT
mkdir "$work/data"

log "Tải $name"
rclone copy "$dst" "$work" --include "/$name.tar.age" --include "/$name.sha256" --stats=0
(cd "$work" && sha256sum --check --status "$name.sha256") || fail 'checksum bản sao lưu không khớp'

log 'Giải mã và đối chiếu manifest'
age -d -i "$AGE_IDENTITY_FILE" "$work/$name.tar.age" | tar -C "$work/data" -xf -
cd "$work/data"
jq -r '.files[] | .sha256 + "  " + .path' manifest.json | sha256sum --check --status || fail 'manifest không khớp nội dung'
[[ "$(find database.dump files -type f | sort | sha)" == "$(jq -r '.files[].path' manifest.json | sort | sha)" ]] || fail 'danh sách tệp khác manifest'
log "Schema: $(jq -r .schemaVersion manifest.json), sao lưu lúc $(jq -r .createdAt manifest.json)"

log 'Khôi phục database'
pg_restore --dbname="$PGDATABASE" --single-transaction --exit-on-error --no-owner --no-privileges database.dump

log 'Khôi phục tệp'
rclone copy files "$new" --checksum --stats=0
rclone check files "$new" --download --stats=0 || fail 'tệp trên bucket đích khác bản sao lưu'

# Tham chiếu chéo: mọi tệp còn dùng trong database phải có trong bản sao lưu (tệp REJECTED đã bị xóa khỏi kho).
# Bản nhỏ của ảnh nằm cạnh bản chính, khóa thêm đuôi -<rộng> (modules/files/service.ts).
# Đọc qua to_jsonb để bản sao lưu cũ chưa có cột này vẫn khôi phục được.
sql "select \"storageKey\" from stored_files where \"scanStatus\" <> 'REJECTED'
  union all select \"storageKey\" || '-' || small.suffix from stored_files,
    jsonb_array_elements_text(coalesce(to_jsonb(stored_files) -> 'smallWidths', '[]')) small(suffix) where \"scanStatus\" <> 'REJECTED'" | LC_ALL=C sort >"$work/expected"
(cd files && find . -type f | sed 's|^\./||') | LC_ALL=C sort >"$work/actual"
missing="$(LC_ALL=C comm -23 "$work/expected" "$work/actual" | grep -c . || true)"
log "Tệp trong database: $(wc -l <"$work/expected"), tệp đã khôi phục: $(wc -l <"$work/actual"), thiếu: $missing"
[[ "$missing" == 0 ]] || fail "database nhắc tới $missing tệp không có trong bản sao lưu"
log "Khôi phục xong $name"
