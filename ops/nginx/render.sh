#!/bin/sh
# Dùng: render.sh <tên miền> <thư mục gốc> <cổng web> <cổng api> > /etc/nginx/sites-available/<tên>
set -eu
[ $# -eq 4 ] || { echo "Dùng: $0 <tên miền> <thư mục gốc> <cổng web> <cổng api>" >&2; exit 2; }
sed -e "s|__DOMAIN__|$1|g" -e "s|__BASE__|$2|g" -e "s|__WEB_PORT__|$3|g" -e "s|__API_PORT__|$4|g" \
  "$(dirname "$0")/site.conf.template"
