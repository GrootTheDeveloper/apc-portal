# Runbook: sao lưu và khôi phục

Thực hiện FLOW-23, OPS-02 đến OPS-05, OPS-10, SEC-14. Mã nằm ở `ops/backup/`. Mục tiêu: mất dữ liệu tối đa 24 giờ (RPO), khôi phục trong 4 giờ (RTO).

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi khóa, địa chỉ máy chủ hay email thật vào đây.

**Hiện trạng:** mã đã chạy thử trên Docker local. Chưa có VPS và bucket R2 nên chưa có lịch chạy hằng ngày, chưa có bản sao lưu production nào.

## 1. Cách hoạt động

`backup.sh` chạy lần lượt: `pg_dump` → chép tệp từ kho S3 → manifest (thời gian, phiên bản schema, SHA-256 từng tệp) → mã hóa bằng `age` → đẩy lên bucket sao lưu bằng `rclone` → **đọc lại từ bucket, so checksum** → xóa bản hết hạn → ghi `/status/last-success`. Trang Hệ thống của Portal đọc tệp này qua volume `apc-backup-status` (gắn chỉ đọc vào API) để hiện lần sao lưu gần nhất.

- Mỗi bản gồm `apc-<UTC>.tar.age` và `apc-<UTC>.sha256`. File `.sha256` chỉ được ghi sau khi đọc lại khớp, nên có `.sha256` nghĩa là bản đã xác minh.
- Giữ mọi bản trong 30 ngày; bản muộn nhất của mỗi tháng giữ 12 tháng. Ngày tính theo UTC. Bản dở dang (không có `.sha256`) không được tính vào hai mức này và bị dọn sau 30 ngày.
- Lỗi ở bất kỳ bước nào: thoát mã khác 0, gửi email cho `ALERT_EMAIL`. Lỗi trước khi bản mới xác minh xong thì **không xóa bản cũ nào**.
- Quá 5 bản hết hạn cùng lúc thì dừng và cảnh báo, vì thường do đồng hồ máy chủ chạy sai. Đã kiểm tra đồng hồ và danh sách bản mà vẫn đúng (ví dụ sao lưu ngừng nhiều ngày) thì chạy lại với `-e PRUNE_MAX=<số>`.
- `exports/` (file xuất dữ liệu cá nhân, phải xóa sau 24 giờ theo DATA-09) **không** được sao lưu. Sau khi khôi phục, các file xuất cũ không tải được nữa; người dùng xuất lại.

## 2. Cài đặt một lần (cần VPS và R2)

1. Trên máy cá nhân của `TECH_ADMIN`, **không phải VPS**: `age-keygen -o apc-backup.key`. Giữ file này ở hai nơi ngoài VPS và ngoài R2, do hai người giữ. Mất khóa là mất mọi bản sao lưu. VPS chỉ có khóa công khai `age1...`.
2. `TOTP_ENCRYPTION_KEY` của production cũng phải cất riêng cùng chỗ với khóa `age`: database khôi phục mà thiếu khóa này thì không ai có vai trò đặc quyền xác thực 2 lớp được. Không để khóa này trong bản sao lưu (SEC-16).
3. Tạo bucket R2 riêng cho sao lưu, khóa API riêng chỉ có quyền trên bucket đó. Bucket tệp gốc dùng khóa chỉ đọc.
4. Tạo `/srv/apc/backup.env` (quyền `600`). Docker đọc nguyên văn: không đặt giá trị trong dấu nháy.

   | Biến | Giá trị |
   | --- | --- |
   | `DATABASE_URL` | URL của Postgres trong mạng Compose. Ký tự đặc biệt trong mật khẩu viết dạng `%XX` |
   | `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` | Kho tệp gốc (chỉ đọc) |
   | `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY`, `BACKUP_S3_BUCKET` | Kho sao lưu |
   | `AGE_RECIPIENT` | Khóa công khai `age1...` |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Như API. Có `SMTP_USER` thì bắt buộc TLS |
   | `ALERT_EMAIL` | Hộp thư nhận cảnh báo của `TECH_ADMIN` |
   | `S3_PROVIDER`, `S3_REGION` | Bỏ trống với R2 |

5. Build image ở CI hoặc máy cá nhân rồi đẩy lên `ghcr.io` như image API (VPS không build): `docker build -t <image sao lưu> ops/backup`.
6. Cron của VPS, 02:00 giờ Việt Nam. `--name` cố định để hai lượt không chạy chồng; có giới hạn tài nguyên (OPS-08). Volume `apc-backup-work` nằm trên đĩa và cần trống khoảng 2 lần dung lượng kho tệp:

   ```cron
   0 19 * * * docker run --rm --name apc-backup --cpus 0.5 --memory 512m --network <mạng compose> --env-file /srv/apc/backup.env -v apc-backup-work:/work -v apc-backup-status:/status <image sao lưu> 2>&1 | logger -t apc-backup
   ```

   Dòng trên viết cho máy chủ đặt giờ UTC. Nếu container không khởi động được thì không có email từ script; khi đó cảnh báo "quá 26 giờ không có bản mới" của Netdata là lớp phát hiện ([incident.md](./incident.md) mục 4).
7. Chạy tay lần đầu và kiểm tra cảnh báo bằng cách cố ý đặt sai khóa: thêm `-e BACKUP_S3_SECRET_KEY=sai`, phải nhận được email.

## 3. Khôi phục

1. Mở sự cố trong sổ ([incident.md](./incident.md)). Xác định thời điểm hỏng và chọn bản **trước** thời điểm đó.
2. Bật chế độ bảo trì, dừng API. **Không xóa database hay bucket cũ.**
3. Tạo database trống và bucket trống mới. Script từ chối đích đã có dữ liệu.
4. Tạo `restore.env` gồm các biến `BACKUP_S3_*` như trên và: `RESTORE_DATABASE_URL`, `RESTORE_S3_ENDPOINT`, `RESTORE_S3_ACCESS_KEY`, `RESTORE_S3_SECRET_KEY`, `RESTORE_S3_BUCKET`, `AGE_IDENTITY_FILE=/key/age.key`. Container chạy bằng uid 10001, file khóa phải đọc được với uid đó.
5. Chạy (thay `latest` bằng `apc-YYYYMMDDTHHMMSSZ` nếu chọn bản cụ thể):

   ```sh
   docker run --rm --network <mạng compose> --env-file restore.env \
     -v "$PWD/age.key:/key/age.key:ro" -v apc-backup-work:/work <image sao lưu> ./restore.sh latest
   ```

   Script kiểm tra checksum, giải mã, đối chiếu manifest, khôi phục database trong một transaction, đẩy tệp lên rồi so lại, và kiểm tra mọi tệp database nhắc tới đều có. Mã thoát khác 0 thì không dùng kết quả; xóa đích và làm lại. Xong thì xóa file khóa khỏi VPS.
6. Trước khi mở API, thu hồi mọi phiên, vì phiên đã đăng xuất sau lúc sao lưu sẽ sống lại:

   ```sql
   update sessions set "revokedAt" = now() where "revokedAt" is null;
   ```

7. Xem `notification_deliveries` còn `PENDING`, `SENDING`, `RETRY`: có thể đã được gửi sau lúc sao lưu và sẽ gửi lại khi API chạy. Quyết định giữ hay chuyển `FAILED`.
8. Đối chiếu sổ sự cố và yêu cầu dữ liệu xử lý **sau** thời điểm sao lưu: làm lại việc ẩn danh/xóa, khóa tài khoản, thu hồi vai trò, rút đồng ý công khai (FLOW-23 bước 5). Bản sao lưu không biết những thay đổi này.
9. Dùng đúng tag image khớp schema đã in ra; image mới hơn thì chạy migration trước.
10. Trỏ `DATABASE_URL` và `S3_BUCKET` của API sang đích mới, khởi động, kiểm tra: `/health`, trang công khai, đăng nhập, mở một tệp, đăng nhập 2 lớp của một tài khoản đặc quyền. Rồi tắt bảo trì.
11. Ghi vào sổ: khoảng dữ liệu mất, thời gian khôi phục. Giữ database và bucket cũ tới khi đóng sự cố.

## 4. Biên bản diễn tập

Diễn tập lại ít nhất mỗi học kỳ (OPS-05). Thêm một mục mới, không sửa mục cũ.

### 23/12/2026 — **local** (Docker trên máy phát triển)

Diễn tập lại vì database đã từ 24 lên 63 bảng. Vẫn **không** thay cho diễn tập trên VPS với R2.

| Mục | Giá trị |
| --- | --- |
| Nguồn | Database mẫu `db:seed-demo`, 63 bảng, 1.780 dòng; bucket 74 tệp trên SeaweedFS |
| Đích | Database và bucket trống |
| Bản dùng | `apc-20261223T073320Z`, schema `20261223020000_thu_chi`, 5.992.056 byte |
| Thời gian | Sao lưu 3,2 giây, khôi phục 3,7 giây |

| Kiểm tra | Kết quả |
| --- | --- |
| Số dòng và MD5 nội dung của 63 bảng, nguồn so với đích | Giống hết |
| Số chỉ mục, ràng buộc, kiểu liệt kê | Bằng nhau: 242, 231, 66 |
| 74 tệp, so từng byte | Giống hết; 41 tệp database nhắc tới đều có |
| API chạy trên bản khôi phục | `/health`, trang công khai, trang Hôm nay, sổ thu chi trả 200 |
| Đăng nhập 2 lớp sau khôi phục | Được, với đúng `TOTP_ENCRYPTION_KEY` cũ |
| Khôi phục vào đích đã có dữ liệu | Từ chối |

### 17/12/2026 — **local** (Docker trên máy phát triển)

Bằng chứng này chỉ chứng minh script chạy đúng. Nó **không** thay cho diễn tập trên VPS với R2, vốn vẫn phải làm trước lần phát hành đầu tiên.

| Mục | Giá trị |
| --- | --- |
| Nguồn | Database `apc_o5` (dữ liệu `db:seed`), bucket `apc-o5` trên SeaweedFS, 12 tệp tải lên qua API |
| Kho sao lưu | Bucket `apc-o5-backup` trên cùng SeaweedFS, khóa `age` tạo tạm |
| Đích | Database `apc_o5_restore` và bucket `apc-o5-restore`, đều trống |
| Bản dùng | `apc-20261217T144836Z`, schema `20261124170000_b3_add_totp_and_recovery_codes`, 819.592 byte |
| Thời gian | Sao lưu khoảng 4 giây, khôi phục 3,3 giây. Dữ liệu rất nhỏ, không dùng để suy ra RTO |

| Kiểm tra | Kết quả |
| --- | --- |
| Số dòng và MD5 nội dung của 24 bảng, nguồn so với đích | Giống hết |
| 12 tệp, so từng byte (`rclone check --download`) | Giống hết; `exports/` không có trong bản sao lưu |
| API chạy trên database và bucket đã khôi phục | `/health`, `/public/events`, `/public/projects`, `/public/about` trả 200; đăng nhập được; ảnh tải về trùng SHA-256 với nguồn |
| Thu hồi phiên | Cookie cũ trả 200 trước câu SQL, 401 sau câu SQL |
| Khôi phục vào đích đã có dữ liệu | Từ chối, mã thoát 1 |
| Sai khóa `age` | Dừng, mã thoát 2, đích vẫn trống |
| Sửa 1 byte của bản trên kho | Từ chối vì checksum, mã thoát 1 |
| Sao lưu với sai khóa kho / sai mật khẩu database | Mã thoát 1, email cảnh báo tới Mailpit, các bản cũ còn nguyên |
| Xóa bản hết hạn | Xóa đúng `20241231` và `20261010`; giữ `20260930`, `20261031` (cuối tháng) và `20261101` |

Chưa kiểm tra: R2 thật, SMTP có TLS và mật khẩu, lịch cron, đăng nhập 2 lớp sau khôi phục, thời gian với lượng dữ liệu thật.
