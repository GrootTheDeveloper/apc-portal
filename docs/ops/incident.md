# Runbook: theo dõi và xử lý sự cố

Thực hiện FLOW-29, OPS-09, AC-12. Phạm vi lần phát hành đầu theo PRD §13.1: công cụ ngoài Portal, sổ sự cố ngoài repository.

**Hiện trạng:** chưa có VPS, UptimeRobot, Netdata và sổ sự cố. Mục 4 là ngưỡng khởi điểm, chưa được cấu hình hay đo thử.

## 1. Sổ sự cố

Google Sheet "APC Portal – Sổ sự cố" trong Google Drive của CLB, chỉ chia sẻ cho người giữ `TECH_ADMIN` và `BOARD`. **Không đặt trong repository.** Không ghi dữ liệu cá nhân, mã hồ sơ, mật khẩu hay khóa; cần nhắc tới một người thì ghi id tài khoản.

Mỗi sự cố một dòng. Hàng tiêu đề, chép nguyên:

```
Mã sự cố	Phát hiện lúc	Nguồn phát hiện	Mức độ	Dịch vụ	Ảnh hưởng	Người xử lý	Timeline	Nguyên nhân	Cách khắc phục	Dữ liệu ảnh hưởng	Ngăn tái diễn	Đóng lúc
```

| Cột | Cách ghi |
| --- | --- |
| Mã sự cố | `INC-YYYYMMDD-NN`, ngày phát hiện giờ Việt Nam, `NN` từ `01` mỗi ngày. Đây là mã nhập khi dùng quyền `INCIDENT` |
| Phát hiện lúc, Đóng lúc | `YYYY-MM-DD HH:mm`, giờ Việt Nam |
| Nguồn phát hiện | UptimeRobot, Netdata, email sao lưu, GitHub Actions, người dùng báo |
| Mức độ | `SEV1`, `SEV2`, `SEV3` (mục 2) |
| Dịch vụ | web, api, media, postgres, clamav, nginx, email, sao lưu, VPS |
| Người xử lý | Vai trò và id tài khoản |
| Timeline | Mỗi mốc một dòng `HH:mm — việc đã làm`; kèm mã tham chiếu (`x-request-id`) nếu có |
| Dữ liệu ảnh hưởng | "Không", hoặc loại dữ liệu và khoảng thời gian bị mất/lộ |

Dòng mẫu (giả định, không phải sự cố thật): `INC-20270101-01`, 2027-01-01 09:02, UptimeRobot, SEV1, api, "Không đăng nhập và nộp đơn được", …, 2027-01-01 09:40.

## 2. Mức độ

| Mức | Khi nào | Bắt đầu xử lý |
| --- | --- | --- |
| `SEV1` | Portal không truy cập được, mất hoặc nghi lộ dữ liệu, mất quyền quản trị | Ngay; báo `BOARD` |
| `SEV2` | Một luồng chính hỏng (đăng nhập, nộp đơn, đăng ký sự kiện, email), sao lưu lỗi, lệch đồng hồ | Trong ngày |
| `SEV3` | Vượt ngưỡng nhưng người dùng chưa bị ảnh hưởng | Trong tuần |

## 3. Các bước

1. Xác nhận cảnh báo là thật, mở dòng mới trong sổ, đặt mức độ. Nhiều cảnh báo cùng nguyên nhân ghi chung một dòng.
2. Giới hạn ảnh hưởng trước, tìm nguyên nhân sau: tắt staging, quay lại tag trước, hoặc bật bảo trì. Nguy cơ hỏng dữ liệu thì bật bảo trì ngay.
3. Giữ log trước khi khởi động lại: `docker logs --since 1h <container>`. Không dán log vào sổ hay nhóm chat.
4. Xử lý theo bảng:

   | Dấu hiệu | Việc đầu tiên |
   | --- | --- |
   | API không phản hồi | Xem log API và Postgres; vừa triển khai thì rollback |
   | Đĩa gần đầy | Tắt staging, dọn image không dùng và log. **Không xóa database, volume hay bản sao lưu** |
   | RAM/swap cao | Tắt staging, xem `docker stats`; vẫn cao thì bật bảo trì rồi khởi động lại container gây ra |
   | Lệch đồng hồ | `chronyc tracking`; bật bảo trì tới khi đồng bộ lại, vì mã 2 lớp sẽ sai (FLOW-27). Không chạy sao lưu khi giờ sai |
   | Sao lưu lỗi | Đọc log `apc-backup`, sửa, **chạy lại tay trong ngày** để giữ RPO 24 giờ. Không tự xóa bản cũ |
   | Email tồn đọng | Xem trạng thái Brevo và hạn mức ngày; nghiệp vụ chính không bị ảnh hưởng (BR-17) |
   | Mất dữ liệu | [restore.md](./restore.md) mục 3 |
   | Nghi lộ dữ liệu | Bật bảo trì, thay khóa liên quan, thu hồi phiên, báo `BOARD` ngay |

5. Người dùng bị ảnh hưởng thì `BOARD` thông báo.
6. Kiểm tra `/api/health`, đăng nhập và luồng vừa hỏng. Tắt bảo trì.
7. Điền nguyên nhân, dữ liệu ảnh hưởng, việc ngăn tái diễn rồi đóng.

## 4. Cảnh báo

Cảnh báo chỉ nêu dịch vụ, chỉ số và giá trị; không chứa dữ liệu người dùng.

Netdata trên VPS, gửi email cho `TECH_ADMIN`. Đây là **ngưỡng khởi điểm** cho VPS 2 vCPU / 4 GB, chọn theo kinh nghiệm chung. Phải thay bằng số từ báo cáo kiểm thử tải của Q6 trên staging trước khi phát hành (PRD §11 mục 15).

| Chỉ số | Cảnh báo | Nghiêm trọng | Nguồn trong Netdata |
| --- | --- | --- | --- |
| CPU | > 80% trong 10 phút | > 95% trong 5 phút | `system.cpu` |
| RAM (không tính cache) | > 85% trong 5 phút | > 95% trong 2 phút | `system.ram` |
| Swap | > 25% | > 50% | `mem.swap` |
| Số tiến trình (PID) | > 70% giới hạn | > 90% giới hạn | `system.active_processes` |
| Dung lượng đĩa | > 80% | > 90% | `disk.space` |
| I/O đĩa (thời gian bận) | > 80% trong 10 phút | > 95% trong 10 phút | `disk.util` |
| Đồng bộ thời gian | — | Mất đồng bộ quá 5 phút hoặc lệch > 1 giây | collector `timex`, `chrony` |
| Tỷ lệ HTTP 5xx | > 1% trong 5 phút, tối thiểu 20 request | > 5% trong 5 phút, tối thiểu 20 request | `web_log` đọc access log Nginx |
| Email quá hạn gửi | > 20 email quá hạn 15 phút | > 50 email quá hạn 15 phút | collector `sql`, câu lệnh dưới |
| Sao lưu | — | `last-success` không đổi quá 26 giờ, hoặc không có file | collector `filecheck` trên volume `apc-backup-status` |

Câu đếm email, chỉ trả về một con số. Dùng tài khoản Postgres riêng chỉ được `SELECT` các cột này:

```sql
select count(*) from notification_deliveries
where status in ('PENDING', 'RETRY', 'SENDING') and "nextAttemptAt" < now() - interval '15 minutes';
```

UptimeRobot, độc lập với VPS: `https://<tên miền>/api/health` mỗi 5 phút hoặc ngắn hơn tùy gói; hạn chứng chỉ TLS còn dưới 14 ngày. Phiếu O5 yêu cầu nhận email trong 5 phút sau khi dừng API, nên phải đo thật; chu kỳ 5 phút có thể không đạt.

## 5. Phải thử trước khi phát hành

- [ ] Dừng container API: nhận email trong 5 phút.
- [ ] Dừng `chrony`: nhận cảnh báo mất đồng bộ thời gian.
- [ ] Đổi sai khóa kho sao lưu, chạy tay: nhận email.
- [ ] Để `last-success` cũ hơn 26 giờ: nhận cảnh báo Netdata.
- [ ] Ghi một sự cố diễn tập đủ từ phát hiện đến đóng trong sổ.
