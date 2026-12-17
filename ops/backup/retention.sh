#!/usr/bin/env bash
# Chọn bản sao lưu hết hạn (OPS-10): giữ mọi bản trong 30 ngày; bản cuối mỗi tháng giữ 12 tháng.
# stdin: tên bản ĐÃ XÁC MINH, mỗi dòng một tên. Tham số: ngày hiện tại (YYYY-MM-DD, UTC). stdout: tên cần xóa.
# Chỉ tính toán, không xóa gì. Tên không đúng dạng thì bỏ qua; bản mới nhất không bao giờ bị chọn.
set -euo pipefail

today="$1"
day_cutoff="$(date -u -d "$today - 30 days" +%Y%m%d)"
month_cutoff="$(date -u -d "${today%-*}-01 - 12 months" +%Y%m)"

{ grep -E '^apc-[0-9]{8}T[0-9]{6}Z$' || true; } | sort -ru | awk -v day="$day_cutoff" -v month="$month_cutoff" '
  {
    d = substr($0, 5, 8); m = substr($0, 5, 6)
    last_of_month = !(m in seen); seen[m] = 1
    if (NR == 1 || d >= day || (last_of_month && m >= month)) next
    print
  }'
