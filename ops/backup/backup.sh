#!/usr/bin/env bash
# Sao lưu hằng ngày (FLOW-23, OPS-02, OPS-10, SEC-14). Biến môi trường và cách chạy: docs/ops/restore.md.
# Kho sao lưu: apc-<UTC>.tar.age và apc-<UTC>.sha256. File .sha256 chỉ được ghi SAU khi đọc lại bản vừa đẩy và
# khớp checksum, nên có .sha256 = bản đã xác minh. Chỉ bản đã xác minh mới được tính khi giữ/xóa.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
. ./common.sh

name="apc-$(date -u +%Y%m%dT%H%M%SZ)"
step='kiểm tra cấu hình'
work=''

alert() {
  local to="${ALERT_EMAIL:-}" scheme=smtp tls=()
  [[ -n "$to" && -n "${SMTP_HOST:-}" && -n "${SMTP_FROM:-}" ]] || { log 'CHƯA GỬI cảnh báo: thiếu ALERT_EMAIL, SMTP_HOST hoặc SMTP_FROM' >&2; return 1; }
  [[ "${SMTP_SECURE:-false}" == true ]] && scheme=smtps
  # Có tài khoản SMTP thì bắt buộc TLS, không gửi mật khẩu dạng rõ.
  [[ -n "${SMTP_USER:-}" ]] && tls=(--ssl-reqd)
  local from="${SMTP_FROM##*<}"; from="${from%>}"
  # Nội dung chỉ có tên bản và bước lỗi; chi tiết nằm trong log của container.
  printf 'From: %s\r\nTo: %s\r\nSubject: [APC Portal] Backup failed: %s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nSao lưu %s thất bại ở bước: %s.\r\nKhông xóa thêm bản cũ nào sau lỗi này. Xem log container sao lưu và docs/ops/incident.md.\r\n' \
    "$from" "$to" "$name" "$name" "$step" |
    curl -sS --fail --max-time 30 --retry 2 "${tls[@]}" \
      -K <([[ -z "${SMTP_USER:-}" ]] || printf 'user = "%s:%s"\n' "$SMTP_USER" "${SMTP_PASSWORD:-}") \
      --url "$scheme://$SMTP_HOST:${SMTP_PORT:-587}" --mail-from "$from" --mail-rcpt "$to" --upload-file -
}

finish() {
  local code=$?
  trap - EXIT
  [[ -n "$work" ]] && rm -rf -- "${work:?}"
  if ((code)); then
    log "THẤT BẠI: $name ở bước: $step" >&2
    if alert; then log 'Đã gửi email cảnh báo'; else log 'Không gửi được email cảnh báo' >&2; fi
  fi
  exit "$code"
}
trap finish EXIT
trap 'exit 1' INT TERM

need DATABASE_URL S3_ENDPOINT S3_ACCESS_KEY S3_SECRET_KEY S3_BUCKET AGE_RECIPIENT \
  BACKUP_S3_ENDPOINT BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY BACKUP_S3_BUCKET
[[ "$S3_ENDPOINT/$S3_BUCKET" != "$BACKUP_S3_ENDPOINT/$BACKUP_S3_BUCKET" ]] || fail 'kho sao lưu trùng kho tệp gốc'
remote SRC "$S3_ENDPOINT" "$S3_ACCESS_KEY" "$S3_SECRET_KEY"
remote DST "$BACKUP_S3_ENDPOINT" "$BACKUP_S3_ACCESS_KEY" "$BACKUP_S3_SECRET_KEY"
dst="DST:$BACKUP_S3_BUCKET"
pg_env "$DATABASE_URL"
work="$(mktemp -d "${WORK_DIR:-/work}/backup.XXXXXX")"
mkdir -p "$work/data/files"

# Database trước, tệp sau: API ghi tệp vào kho trước khi ghi dòng stored_files, nên mọi tệp mà bản dump
# nhắc tới đều có trong bản chép.
step='pg_dump'
log "Bắt đầu $name"
pg_dump --format=custom --no-owner --no-privileges --file="$work/data/database.dump"
schema="$(sql 'select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by finished_at desc, migration_name desc limit 1')"

# Bỏ exports/: file xuất dữ liệu cá nhân phải mất sau 24 giờ (DATA-09), không được sống 12 tháng trong bản sao lưu.
# ponytail: mỗi bản chứa toàn bộ tệp (khoảng 42 bản). Kho tệp lên vài GB thì chuyển sang chép tăng dần.
step='chép tệp từ kho S3'
rclone copy "SRC:$S3_BUCKET" "$work/data/files" --exclude '/exports/**' --checksum --stats=0

step='tạo manifest'
(cd "$work/data" && find database.dump files -type f -print0 | sort -z | xargs -0 sha256sum) >"$work/sums"
jq -Rn --arg name "$name" --arg createdAt "$(date -u +%FT%TZ)" --arg schema "$schema" \
  '{name: $name, createdAt: $createdAt, schemaVersion: $schema,
    files: [inputs | {sha256: .[0:64], path: .[66:]}]}' <"$work/sums" >"$work/data/manifest.json"

step='mã hóa'
tar -C "$work/data" -cf - . | age -r "$AGE_RECIPIENT" -o "$work/$name.tar.age"

step='đẩy lên kho sao lưu'
sum="$(sha <"$work/$name.tar.age")"
rclone copyto "$work/$name.tar.age" "$dst/$name.tar.age" --stats=0

step='đọc lại và so checksum'
[[ "$(rclone cat "$dst/$name.tar.age" | sha)" == "$sum" ]] || fail 'checksum bản trên kho không khớp'
printf '%s  %s\n' "$sum" "$name.tar.age" | rclone rcat "$dst/$name.sha256"
[[ "$(rclone cat "$dst/$name.sha256")" == "$sum  $name.tar.age" ]] || fail 'không đọc lại được file checksum'
log "Đã xác minh $name: $(stat -c %s "$work/$name.tar.age") byte, sha256 $sum"

# Chỉ tới đây khi bản mới đã xác minh: mọi lỗi phía trên đều thoát trước khi xóa.
step='xóa bản hết hạn'
verified="$(rclone lsf --files-only "$dst" --include '/apc-*.sha256' | sed 's/\.sha256$//' | sort)"
[[ "$(tail -n 1 <<<"$verified")" == "$name" ]] || fail "bản mới nhất trên kho không phải $name; kiểm tra đồng hồ máy chủ"
expired="$(./retention.sh "$(date -u +%F)" <<<"$verified")"
count="$(grep -c . <<<"$expired" || true)"
# Bình thường mỗi ngày hết hạn tối đa vài bản. Nhiều bất thường thường do đồng hồ chạy sai: dừng để người xem.
((count <= ${PRUNE_MAX:-5})) || fail "có $count bản hết hạn, vượt PRUNE_MAX=${PRUNE_MAX:-5}; không xóa bản nào"
while read -r old; do
  [[ -n "$old" ]] || continue
  # .sha256 trước: đứt giữa chừng thì phần còn lại thành bản dở dang, lần sau được dọn ở vòng dưới.
  rclone deletefile "$dst/$old.sha256"
  rclone deletefile "$dst/$old.tar.age"
  log "Đã xóa bản hết hạn $old"
done <<<"$expired"
# Bản dở dang (đẩy hỏng, chưa có .sha256) quá 30 ngày.
limit="apc-$(date -u -d '30 days ago' +%Y%m%d)"
rclone lsf --files-only "$dst" --include '/apc-*.tar.age' | sed 's/\.tar\.age$//' | sort |
  comm -23 - <(printf '%s\n' "$verified") | while read -r old; do
    [[ "$old" < "$limit" ]] || continue
    rclone deletefile "$dst/$old.tar.age"
    log "Đã xóa bản dở dang $old"
  done

# Netdata (filecheck) cảnh báo khi file này quá 26 giờ không đổi, kể cả khi cron không chạy.
step='ghi trạng thái'
printf '%s\n' "$name" >"${STATUS_DIR:-/status}/last-success"
# API chạy bằng uid khác cần đọc được; tệp chỉ có tên bản sao lưu.
chmod 644 "${STATUS_DIR:-/status}/last-success"
log "Hoàn tất $name, xóa $count bản hết hạn"
