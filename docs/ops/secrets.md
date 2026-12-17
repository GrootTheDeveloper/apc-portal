# Runbook: thay secrets

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Thay định kỳ mỗi nhiệm kỳ, khi người giữ khóa rời vai trò, và **ngay lập tức** khi nghi lộ. Lộ secret là sự cố: ghi sổ theo `incident.md`. Không gửi secret qua email hay nhóm chat.

Sau khi sửa `.env`: `cd /srv/apc && IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yaml up -d --wait api`.

| Secret | Cách thay | Ảnh hưởng |
| --- | --- | --- |
| `SMTP_PASSWORD` | Tạo khóa mới ở Brevo → sửa `.env` → áp dụng → gửi thử → xóa khóa cũ | Không |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Tạo token R2 mới chỉ cho bucket của môi trường đó → sửa → áp dụng → tải thử một tệp → xóa token cũ | Không |
| `POSTGRES_PASSWORD` | `docker exec -it apc-production-postgres-1 psql -U apc apc_portal`, gõ `\\password` (không lưu vào lịch sử) → sửa `.env` → áp dụng. Chỉ sửa `.env` thì database không đổi mật khẩu | API gián đoạn vài giây |
| `TOTP_ENCRYPTION_KEY` | Xem bên dưới | Mọi `BOARD`, `TECH_ADMIN` phải thiết lập lại 2 lớp |
| `VPS_SSH_KEY` | Tạo cặp khóa mới → thêm vào `authorized_keys` → sửa GitHub environment → chạy thử staging → xóa khóa cũ | Không |
| `DO_FIREWALL_TOKEN` | Tạo token mới quyền `firewall:update` → sửa GitHub environment → thu hồi token cũ | Không |
| Khóa `age` của backup | Xem `restore.md`; giữ khóa cũ đến khi bản backup cuối cùng dùng nó hết hạn | Không |

## TOTP_ENCRYPTION_KEY

Khóa này giải mã secret 2 lớp và băm mã khôi phục. Đổi khóa thì dữ liệu cũ **không đọc được nữa** và chưa có lệnh mã hóa lại, nên chỉ đổi khi khóa bị lộ. Bật bảo trì, sao lưu, hẹn trước tất cả người giữ vai trò đặc quyền. Trước khi đổi phải có phương án đặt lại 2 lớp cho ít nhất một `BOARD` và một `TECH_ADMIN` (chức năng B6); làm thử trên staging trước.

Nghi phiên đăng nhập bị lộ: thu hồi toàn bộ bằng `update sessions set "revokedAt" = now() where "revokedAt" is null;`, mọi người đăng nhập lại.
