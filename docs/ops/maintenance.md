# Runbook: bật/tắt bảo trì

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

| Việc | Production | Staging |
| --- | --- | --- |
| Bật | `touch /srv/apc/maintenance.on` | `touch /srv/apc-staging/maintenance.on` |
| Tắt | `rm /srv/apc/maintenance.on` | `rm /srv/apc-staging/maintenance.on` |

Có hiệu lực ngay, không cần reload Nginx. Mọi đường dẫn, gồm `/api/*`, trả 503 kèm trang bảo trì.

1. Bảo trì có kế hoạch: Ban Chủ nhiệm thông báo trước (thời gian, lý do).
2. Bật, rồi kiểm tra `curl -I https://<tên miền>/api/health` trả 503. UptimeRobot sẽ báo động; tạm dừng monitor nếu là bảo trì có kế hoạch.
3. Trong lúc bảo trì, kiểm tra API trực tiếp trên VPS: `curl http://127.0.0.1:3000/health`.
4. Bảo trì chỉ chặn người dùng. Tác vụ nền (gửi email, đóng đợt tuyển) vẫn chạy; cần dừng hẳn thì `docker stop apc-production-api-1`.
5. Xong việc: kiểm tra trực tiếp trước, tắt, rồi mở trang chủ và đăng nhập thử.
