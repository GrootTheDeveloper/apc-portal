#!/usr/bin/env bash
# Kiểm tra chọn bản hết hạn. Chạy: bash ops/backup/retention.test.sh
set -euo pipefail
cd "$(dirname "$0")"

check() { # <mô tả> <mong đợi> <thực tế>
  [[ "$2" == "$3" ]] || { printf 'HỎNG: %s\n--- mong đợi\n%s\n--- thực tế\n%s\n' "$1" "$2" "$3"; exit 1; }
  echo "ok: $1"
}
run() { bash ./retention.sh "$1"; }

# 500 ngày liên tiếp, kết thúc 17/12/2026.
all="$(seq 0 499 | sed 's/.*/2026-12-17 - & days/' | date -u -f - +apc-%Y%m%dT190000Z)"
deleted="$(run 2026-12-17 <<<"$all")"
kept="$(comm -23 <(sort <<<"$all") <(sort <<<"$deleted"))"

check 'giữ đủ 31 mốc từ hôm nay về đúng 30 ngày trước' 31 "$(awk 'substr($0,5,8) >= 20261117' <<<"$kept" | wc -l | tr -d ' ')"
check 'ngoài 30 ngày chỉ còn bản cuối tháng, đủ 12 tháng' \
  "$(printf 'apc-%sT190000Z\n' 20251231 20260131 20260228 20260331 20260430 20260531 20260630 20260731 20260831 20260930 20261031)" \
  "$(awk 'substr($0,5,8) < 20261117' <<<"$kept")"
check 'sang tháng 1 thì bản cuối tháng 12 của hai năm trước hết hạn' apc-20251231T190000Z \
  "$(run 2027-01-05 <<<$'apc-20251231T190000Z\napc-20260131T190000Z\napc-20270104T190000Z')"
check 'tháng không có bản ngày cuối thì giữ bản muộn nhất của tháng' apc-20260810T190000Z \
  "$(run 2026-12-17 <<<$'apc-20260810T190000Z\napc-20260811T190000Z\napc-20261216T190000Z')"
check 'ngày cuối tháng có nhiều bản thì giữ bản muộn nhất' apc-20260831T010000Z \
  "$(run 2026-12-17 <<<$'apc-20260831T010000Z\napc-20260831T190000Z\napc-20261216T190000Z')"
check 'bản mới nhất không bị xóa dù quá hạn' '' "$(run 2030-01-01 <<<apc-20260101T190000Z)"
check 'không có bản nào' '' "$(run 2026-12-17 </dev/null)"
check 'bỏ qua tên lạ' '' "$(run 2026-12-17 <<<$'../x\napc-2020\nghi-chu.txt\napc-20200101T000000Z.tmp\napc-20261216T190000Z')"
