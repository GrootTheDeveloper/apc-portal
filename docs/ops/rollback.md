# Runbook: quay lại bản trước

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Dùng khi bản mới qua health check nhưng có lỗi nghiệp vụ. Health check lỗi thì script đã tự quay lại.

1. Ảnh hưởng người dùng thì [bật bảo trì](./maintenance.md).
2. `cd /srv/apc && cat current-tag previous-tag && ./deploy.sh rollback <tên đăng nhập GitHub>`
3. Script dừng nếu database có migration mà bản trước chưa biết. Mở từng `migration.sql` được liệt kê:
   - **Chỉ thêm** (bảng, cột có mặc định hoặc cho phép trống, index): bản cũ chạy được → `./deploy.sh rollback --schema-checked <tên>`.
   - **Xóa, đổi tên, đổi kiểu, thêm cột bắt buộc, thêm giá trị enum đã được dùng**: không quay lại. Sửa tiếp bằng PR mới (forward-fix); không kịp thì khôi phục database theo `restore.md`, chấp nhận mất dữ liệu sau lúc triển khai.
4. Kiểm tra `/api/health`, đăng nhập, một luồng nghiệp vụ; tắt bảo trì; ghi sổ sự cố (`incident.md`).

## Migration lỗi giữa chừng

Ứng dụng vẫn chạy bản cũ. Xem `deploy.log` và:

```sh
cd /srv/apc
IMAGE_TAG=<tag mới> docker compose -f compose.prod.yaml run --rm api node_modules/.bin/prisma migrate status
```

Migration ghi `failed` thì PostgreSQL đã hoàn tác phần nằm trong transaction. Kiểm tra database, rồi `prisma migrate resolve --rolled-back <tên>` và sửa bằng **migration mới**; không sửa migration đã merge. Dữ liệu hỏng thì khôi phục `pre-migrate.dump`:

```sh
touch maintenance.on
IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yaml stop api
docker exec -i apc-production-postgres-1 pg_restore -U apc -d apc_portal --clean --if-exists --single-transaction < pre-migrate.dump
IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yaml start api
rm maintenance.on
```

Để luôn quay lại được: tách thay đổi phá vỡ thành hai bản phát hành (thêm trước, xóa sau khi bản cũ không còn dùng).
