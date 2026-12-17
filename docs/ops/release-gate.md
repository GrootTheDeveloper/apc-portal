# Release gate: phát hành production lần đầu

Từng điều kiện ở [PRD](../01-prd.md) §13, soát ngày 17/12/2026 trên `main` tại `7e5b8ad`. Điều kiện chưa đạt thì dời ngày phát hành, không bỏ qua (QĐ-9). Hạn 02/12/2026 trong kế hoạch đã qua.

**Kết luận: CHƯA ĐƯỢC PHÁT HÀNH. 0/14 điều kiện đạt đầy đủ.** Phần lớn cần VPS, tên miền và tài khoản dịch vụ chưa có.

Chỉ tick khi có bằng chứng (link biên bản, lượt CI) trên staging hoặc production. Kết quả trên máy local ghi vào cột "Đã có", không đủ để tick.

## 1. Điều kiện PRD §13

| | # | Điều kiện | Trạng thái | Đã có | Còn thiếu |
| --- | --- | --- | --- | --- | --- |
| [ ] | 1 | Mọi yêu cầu **Bắt buộc** đã xong hoặc có quyết định đổi phạm vi | Chưa đạt | Quyết định phạm vi ở PRD §13.1 | PR đang mở khi soát: B4 (#64), T6 (#70), C6 (#71), Q6 (#72), B6 (#75), O4 (#76); B5 chưa có PR. Sau khi merge phải soát lại từng mã yêu cầu |
| [ ] | 2 | `AC-01` đến `AC-12` đều đạt | Chưa đạt | Checklist ở `docs/qa/`; CI chạy Playwright | Chạy nghiệm thu đủ 12 tiêu chí trên staging. AC-07 và AC-12 phụ thuộc hạ tầng |
| [ ] | 3 | Không còn lỗi nghiêm trọng | Chưa xác nhận | — | Soát GitHub Issues sau nghiệm thu trên staging, trưởng dự án xác nhận |
| [ ] | 4 | Migration đã thử trên staging | Chưa đạt | CI áp toàn bộ migration lên database trống ở mỗi PR | Staging với dữ liệu mẫu tương đương |
| [ ] | 5 | Backup, restore, rollback đã diễn tập | Chưa đạt | Backup và restore diễn tập trên **local** 17/12/2026: [restore.md](./restore.md) mục 4 | Làm lại với VPS và R2; diễn tập rollback (O4) |
| [ ] | 6 | Domain, TLS, monitoring, log, cảnh báo hoạt động | Chưa đạt | Ngưỡng khởi điểm: [incident.md](./incident.md) mục 4 | Toàn bộ hạ tầng; thử các cảnh báo ở incident.md mục 5 |
| [ ] | 7 | Baseline bảo mật host, firewall, bản vá và báo cáo tải được chấp nhận | Chưa đạt | Kịch bản tải của Q6 ở PR #72 | VPS; chạy tải trên staging; người phê duyệt kỹ thuật ký |
| [ ] | 8 | Ngưỡng cảnh báo đã cấu hình; runbook dừng, khởi động, rollback, restore đã diễn tập trên hạ tầng riêng | Chưa đạt | Runbook restore và incident | Số đo từ Q6, cấu hình Netdata, diễn tập trên VPS, runbook còn lại của O4 |
| [ ] | 9 | `BOARD` và `TECH_ADMIN` đã thiết lập TOTP, cất mã khôi phục | Chưa đạt | TOTP và mã khôi phục đã có trong mã nguồn (B3, #62) | Làm trên production sau bootstrap |
| [ ] | 10 | Tối thiểu hai `BOARD` và hai `TECH_ADMIN` là bốn người khác nhau | Chưa đạt | [bootstrap.md](./bootstrap.md), quy trình cấp vai trò A6 | Chỉ định bốn người, cấp trên production, đặt `ENFORCE_PRIVILEGED_MINIMUM=true` |
| [ ] | 11 | Email đã thử thành công, retry, lỗi vĩnh viễn | Chưa đạt | Test tự động của worker ở `apps/api/src/modules/email/` | Gửi thật qua Brevo từ staging |
| [ ] | 12 | Retention đã chạy thử trên staging, có báo cáo dry-run | Chưa đạt | Tác vụ và lệnh chạy thử đã merge (B7, #73): [retention-dry-run.md](./retention-dry-run.md) | Chạy trên staging, lưu báo cáo |
| [ ] | 13 | Tài khoản quản trị mặc định đã vô hiệu hóa | Chưa xác nhận | Bootstrap tạo mật khẩu tạm ngẫu nhiên, bắt buộc đổi | Trên production: xác nhận không có tài khoản từ `db:seed`, Postgres không dùng mật khẩu mặc định local |
| [ ] | 14 | Tài liệu triển khai, vận hành, bàn giao đã cập nhật | Chưa đạt | bootstrap, restore, incident | Runbook triển khai, rollback, thay secrets, đầy đĩa, lỗi email, mất quyền quản trị, bảo trì, lệch giờ (O4, PR #76 đang mở); soát `docs/08-handover.md` |

## 2. Việc con người phải làm

Không việc nào dưới đây làm được bằng code trong repository. Ghi secret vào trình quản lý mật khẩu của CLB, không vào repository hay nhóm chat.

| | Việc | Người làm | Mở khóa điều kiện |
| --- | --- | --- | --- |
| [ ] | Thuê VPS Ubuntu 24.04, 2 vCPU / 4 GB RAM; cấp khóa SSH; chốt danh sách IP được SSH | Trưởng dự án | 4–8 |
| [ ] | Xin subdomain UMT cho production; lấy tên miền staging; trỏ DNS | Trưởng dự án, APC/Khoa | 6, 11 |
| [ ] | Tạo tài khoản Cloudflare R2: bucket tệp, bucket **sao lưu riêng**, khóa riêng cho từng bucket; làm cho cả staging và production | `TECH_ADMIN` | 5 |
| [ ] | Tạo tài khoản Brevo, xác minh tên miền gửi (SPF, DKIM), lấy khóa SMTP | `TECH_ADMIN` | 11 |
| [ ] | Tạo secrets riêng cho staging và production: mật khẩu database, `TOTP_ENCRYPTION_KEY`, SMTP, R2; đưa vào `.env` trên VPS và GitHub Secrets | `TECH_ADMIN` | 4–6, 9 |
| [ ] | Tạo khóa `age` ngoài VPS, giao hai người cất ở hai nơi | Hai `TECH_ADMIN` | 5 |
| [ ] | Tạo UptimeRobot (health, TLS) và cài Netdata; chọn hộp thư nhận cảnh báo | `TECH_ADMIN` | 6, 8 |
| [ ] | Tạo Google Sheet sổ sự cố, chia sẻ đúng người, ghi một sự cố diễn tập | `TECH_ADMIN`, `BOARD` | 2 (AC-12) |
| [ ] | Chỉ định **bốn người khác nhau**: hai `BOARD` (Ban Chủ nhiệm chọn), hai `TECH_ADMIN` (trưởng dự án chọn); báo trong nhóm riêng | Trưởng dự án, Ban Chủ nhiệm | 9, 10 |
| [ ] | Bốn người đổi mật khẩu, thiết lập 2 lớp, cất mã khôi phục | Bốn người trên | 9, 10 |
| [ ] | Chấp nhận báo cáo tải, baseline host và ngưỡng cảnh báo | Người phê duyệt kỹ thuật | 7, 8 |
| [ ] | Chốt ngày phát hành mới và quyết định phát hành | Trưởng dự án, Ban Chủ nhiệm | — |

## 3. Thứ tự đề nghị

1. Merge các PR còn lại và O4.
2. VPS, tên miền, R2, Brevo, secrets → dựng staging.
3. Trên staging: migration, nghiệm thu AC, tải (Q6), email thật, dry-run retention, sao lưu và khôi phục, rollback, thử cảnh báo. Điền link bằng chứng vào mục 1.
4. Bật sao lưu production, rồi triển khai **cùng tag** với staging, chạy bootstrap, cấp đủ bốn người.
5. Tick đủ 14 dòng thì mới mở cho thành viên.
