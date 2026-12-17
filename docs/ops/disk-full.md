# Runbook: ổ đĩa đầy

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

**Không xóa volume `postgres_data`, không chạy `docker system prune --volumes`, không xóa bản sao lưu chưa hết hạn.**

1. Xem chỗ chiếm: `df -h`, `docker system df`, `journalctl --disk-usage`, `du -xh --max-depth=2 /var /srv | sort -h | tail -20`.
2. Giải phóng theo thứ tự:
   1. Dừng staging: `cd /srv/apc-staging && IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yaml down` (giữ volume).
   2. Image cũ: liệt kê `docker images`, xóa từng tag **khác** `current-tag` và `previous-tag` bằng `docker rmi <image>:<tag>`; `docker image prune`.
   3. Log: `journalctl --vacuum-size=500M`. Log tăng bất thường thì tìm nguyên nhân trước (`docker logs --tail 50 <container>`).
   4. `/srv/apc/pre-migrate.dump` nếu bản hiện tại đã ổn; `apt clean`.
3. Còn dưới 5% hoặc PostgreSQL báo `No space left on device`: bật [bảo trì](./maintenance.md), dừng API, giải phóng chỗ, khởi động lại PostgreSQL rồi API. Không xóa file trong thư mục dữ liệu PostgreSQL, kể cả `pg_wal`.
4. Vẫn thiếu: mở rộng ổ đĩa ở nhà cung cấp.
5. Kiểm tra `/api/health`, đăng nhập, bản sao lưu gần nhất; tắt bảo trì; ghi sổ sự cố.
