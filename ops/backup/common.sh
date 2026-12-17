# Dùng chung cho backup.sh và restore.sh (source, không chạy trực tiếp).
umask 077
export RCLONE_CONFIG=/dev/null

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
fail() { log "LỖI: $*" >&2; exit 1; }
need() { local v; for v in "$@"; do [[ -n "${!v:-}" ]] || fail "thiếu biến môi trường $v"; done; }

# rclone đọc cấu hình từ biến môi trường: không cần file cấu hình, không lộ khóa trên dòng lệnh.
# remote <tên> <endpoint> <access key> <secret key>
remote() {
  export "RCLONE_CONFIG_$1_TYPE=s3" "RCLONE_CONFIG_$1_PROVIDER=${S3_PROVIDER:-Cloudflare}" \
    "RCLONE_CONFIG_$1_ENDPOINT=$2" "RCLONE_CONFIG_$1_ACCESS_KEY_ID=$3" "RCLONE_CONFIG_$1_SECRET_ACCESS_KEY=$4" \
    "RCLONE_CONFIG_$1_REGION=${S3_REGION:-auto}" "RCLONE_CONFIG_$1_NO_CHECK_BUCKET=true"
}

# Tách URL Postgres thành biến PG*: mật khẩu không hiện trong `ps`; bỏ ?schema=... của Prisma mà libpq không hiểu.
pg_env() {
  [[ "$1" =~ ^postgres(ql)?://([^:@/]+):([^@/]*)@([^:/?]+)(:([0-9]+))?/([^?]+) ]] || fail 'URL database sai dạng'
  local user="${BASH_REMATCH[2]}" password="${BASH_REMATCH[3]}"
  export PGHOST="${BASH_REMATCH[4]}" PGPORT="${BASH_REMATCH[6]:-5432}" PGDATABASE="${BASH_REMATCH[7]}" PGUSER PGPASSWORD
  printf -v PGUSER '%b' "${user//%/\\x}"
  printf -v PGPASSWORD '%b' "${password//%/\\x}"
}
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
sha() { sha256sum | cut -d' ' -f1; }
