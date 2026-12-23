# APC Portal - Danh mục chức năng

| Thuộc tính | Giá trị |
| --- | --- |
| Phiên bản | 1.9 |
| Trạng thái | Cập nhật theo tiến độ merge (Q5) |
| Ngày cập nhật | 23/12/2026 |
| Phạm vi | Chia giai đoạn triển khai từ trang chủ đến Portal MVP |

Tài liệu này là backlog mức tính năng. Quy tắc nghiệp vụ chi tiết vẫn nằm trong [PRD](./01-prd.md), [Roles and Permissions](./02-roles-permissions.md) và [User Flows](./03-user-flows.md). Phân công và thứ tự làm nằm trong [docs/plan](./plan/README.md): P0 ứng với Giai đoạn 1, P1 với Giai đoạn 2, P2 với Giai đoạn 3, P3 với Lên máy chủ và Phát hành.

## 1. P0 - Nền tảng và trang chủ

| Mã | Chức năng | Trạng thái |
| --- | --- | --- |
| FND-01 | Monorepo React/Vite và Node.js/Fastify | Hoàn thành |
| FND-02 | Môi trường local PostgreSQL, Mailpit, SeaweedFS | Hoàn thành |
| FND-03 | Kiểm tra lint, type-check, test và build; CI bắt buộc trước khi merge | Hoàn thành |
| PUB-01 | Trang chủ theo thiết kế đã chốt | Hoàn thành; APC duyệt bản đầu 05/09/2026, trưởng dự án duyệt bản mới 22/12/2026 |
| PUB-02 | Header theo [Sitemap](./04-sitemap.md) mục 5.1 | Hoàn thành |
| PUB-03 | Hero, giá trị cốt lõi, hoạt động, gương mặt, sự kiện, UMTOJ, dự án, tin tức, lời mời gia nhập và footer | Hoàn thành; sự kiện, dự án, tin tức, gương mặt lấy từ database; chữ và ảnh sửa ở trang Website, chờ nội dung thật (Q4) |

Các phần của trang chủ xếp theo `apps/web/src/pages/home/HomePage.tsx`; khi có đợt tuyển thì có thêm dải đợt tuyển. Trang chủ không có khối cơ cấu nhân sự riêng; nội dung đó, nếu được duyệt, thuộc trang `Về APC` hoặc trang riêng ở giai đoạn sau.

## 2. P1 - Website công khai

| Chức năng | Trạng thái |
| --- | --- |
| Trang danh sách và chi tiết sự kiện (E1, E2) | Hoàn thành |
| Trang danh sách và chi tiết tin tức (C1, C2) | Hoàn thành |
| Trang danh sách và chi tiết dự án/sản phẩm (C1, C2) | Hoàn thành |
| Trang Gia nhập APC, đợt tuyển đang mở và biểu mẫu ứng tuyển, tra cứu/rút đơn (R1, R3, R4) | Hoàn thành |
| Trang Về APC và thông tin liên hệ (T1, T2) | Hoàn thành |
| Tìm kiếm nội dung công khai và metadata SEO cơ bản (D3) | Hoàn thành |
| `sitemap.xml`, `robots.txt`, trang lỗi có mã tham chiếu, trang bảo trì (C6) | Hoàn thành |

## 3. P2 - Thành viên và vận hành câu lạc bộ

| Chức năng | Trạng thái |
| --- | --- |
| Đăng nhập, đăng xuất, đổi mật khẩu; Ban Chủ nhiệm cấp lại mật khẩu tạm thời (A2, A4, A5) | Hoàn thành |
| Hồ sơ thành viên dạng trang cá nhân: ảnh bìa, giới thiệu, hoạt động, quyền riêng tư (T3) | Hoàn thành |
| [Bảng tin](./09-feed.md) có ảnh, thích, bình luận, trả lời một cấp | Hoàn thành |
| Hành trình của tôi; Ban của tôi (bài của ban, họp sắp tới, thành viên) | Hoàn thành |
| Thẻ thành viên có QR, hồ sơ công khai theo mã chia sẻ, hàng thành viên ở trang chủ (chỉ người đã đồng ý) | Hoàn thành |
| Quản lý thành viên, ban chuyên môn và nhiệm kỳ (T5, O6) | Hoàn thành |
| Quản lý đợt tuyển, hồ sơ ứng viên và chuyển ứng viên thành thành viên (R2, R5, R6) | Hoàn thành |
| Quản lý sự kiện, đăng ký, điểm danh và xuất danh sách (E4, E5, E6) | Hoàn thành |
| Thông báo nội bộ theo ban/vai trò (C5) | Hoàn thành |
| Nhập/xuất danh sách thành viên bằng CSV (D5) | Hoàn thành |
| Danh bạ thành viên nội bộ (T6) | Hoàn thành |
| Thành viên tự quản lý đồng ý công khai; yêu cầu xuất, sửa, xóa dữ liệu cá nhân (B5) | Hoàn thành |
| Quản trị tin tức, hoạt động, dự án, thông tin APC và tệp nội bộ (C3, C4, T4, D4, D6) | Hoàn thành |
| Phân quyền `MEMBER`, `DEPARTMENT_MANAGER`, `BOARD`, `TECH_ADMIN` | Hoàn thành |
| Ghi audit log và theo dõi email gửi đi (B1, O3) | Hoàn thành |
| Xác thực hai lớp cho tài khoản đặc quyền, khôi phục bằng hai người (B3, B6) và trang xem nhật ký (B4) | Hoàn thành |

### 3.1. Mở rộng cho cả năm hoạt động

Trưởng dự án duyệt 22/12/2026. Trạng thái theo mã trên `main` ngày 23/12/2026. "Xong" là xong phần mã, chưa chạy trên staging hay production.

| Chức năng | Yêu cầu | Trạng thái |
| --- | --- | --- |
| Đăng nhập bằng email, trang Quên mật khẩu, tự đăng xuất máy khác | `AUTH-02`, `AUTH-04`, `AUTH-08`, `AUTH-10` | Xong |
| Tuyển thành viên một trang ba tab: xét đơn, phỏng vấn, chốt và báo kết quả; Dự bị, nộp lại sau khi rút, ứng viên trả lời | `REC-03`, `REC-08`, `REC-13`, `REC-14`, `REC-16` đến `REC-18` | Xong |
| Sửa kết quả đã báo, nhắc khi mở đợt, nhập đơn từ tệp, mời phỏng vấn thẳng | `REC-19` đến `REC-22` | Xong |
| Trang Xem lại đơn, vé | `PUB-10` | Xong |
| Gương mặt APC và trang Các năm công khai | `PUB-09`, `MEM-12` | Xong |
| Hồ sơ và danh bạ mới, bật tắt hiện số Zalo | `MEM-01` đến `MEM-04`, `MEM-10` | Xong |
| Cựu thành viên, tạm nghỉ, ra trường, rời CLB; hỏi thăm; khách quen và đối tác | `MEM-11`, `MEM-13` đến `MEM-16` | Xong |
| Giấy xác nhận thời gian và vai trò; cần ngày vào câu lạc bộ và lịch sử vai trò theo năm | `MEM-17`, `YEAR-05` | Xong; năm chưa ghi lại ban thì giấy chỉ ghi “Thành viên” |
| Thành tích trên trang cá nhân: tự thêm, ghim, ẩn; Ban Chủ nhiệm xác nhận | `MEM-18` | Xong |
| Báo bận trước buổi và rút lại | `EVT-22` | Xong |
| Trang Hệ thống: phần nào đang chạy, phần nào hỏng, cần làm gì | `OPS-06`, `OPS-09`, `PAGE-OPS-01` | Xong phần trang; cảnh báo tự động (`OPS-09`) chờ Netdata, UptimeRobot trên VPS |
| Đổi giờ, hoãn, lấy lại sự kiện; phần Chuẩn bị | `EVT-15`, `EVT-20`, `BR-23` | Xong |
| Điểm danh bằng mã, báo ghi vắng sai | `EVT-07`, `EVT-16`, `EVT-17` | Xong |
| Khảo sát ẩn danh, giấy xác nhận tham gia và trang kiểm giấy | `EVT-18`, `EVT-19` | Xong |
| Cuộc thi lập trình cỡ nhỏ, thi cá nhân | `EVT-21` | Xong |
| Trưởng ban Truyền thông tự đăng bài; quản lý website có bản nháp và bản trước | `CMS-07`, `CMS-08`, `ORG-04`, `ORG-07` | Xong |
| Phần Trong nhà của dự án | `PRT-05` | Xong |
| Mẫu lời nhắn cho email và tin Zalo | `NTF-06`, `NTF-07` | Xong |
| Soạn và gửi thư cho từng nhóm | `NTF-08` | Xong |
| Kế hoạch năm, xem lại các năm học | `YEAR-02`, `YEAR-05` | Xong |
| Nhập năm cũ, sang năm mới, bàn giao, đồ chung | `YEAR-05` đến `YEAR-07` | Xong |
| Sổ thu chi, quyết toán sự kiện | `YEAR-08` | Xong |
| Dịch vụ thu nhỏ ảnh, bỏ EXIF và GPS (`apps/media`) | [Kiến trúc](./06-architecture.md) mục 5, dòng 16 | Xong |
| Thẻ xem trước khi dán link | `SEO-01` | Xong |
| Chỉnh khung ảnh bìa sự kiện, bài viết, dự án và ảnh trang chủ | - | Xong |
| Năm học, sơ kết, đánh giá | `YEAR-01`, `YEAR-03`, `YEAR-04` | Xong |
| Vai trò đặc quyền quá hạn chưa có người nhận thì chưa tắt | `ADM-08`, `RP-03` | Xong |
| Tự ẩn danh đơn quá 12 tháng mỗi đêm | `DATA-05`, `RP-20` | Xong |

Các điểm chưa được duyệt nằm ở [Roles and Permissions](./02-roles-permissions.md) mục 16.

## 4. P3 - Lên máy chủ và phát hành

| Chức năng | Trạng thái |
| --- | --- |
| Lệnh bootstrap tài khoản đặc quyền đầu tiên (A7) | Hoàn thành |
| Image, compose, Nginx, CI/CD và runbook cho staging, production (O4) | Xong phần trong repo, đã thử trên Docker local; chưa có VPS, tên miền |
| Sao lưu, khôi phục, theo dõi và cảnh báo (O5) | Xong phần trong repo, đã diễn tập khôi phục local; chưa có R2, Netdata, UptimeRobot |
| Kiểm thử tải (Q6) | Có kịch bản; lần chạy local còn 0,65% lỗi, chưa đo trên staging ([báo cáo](./ops/load-test.md)) |
| Chạy thử retention (B7) | Hoàn thành; chưa chạy trên staging |
| Phát hành production (O7) và nhập nội dung thật (Q4) | Chưa phát hành: hạn 02/12/2026 đã qua, chờ chốt ngày mới. Điều kiện còn thiếu: [release-gate](./ops/release-gate.md) |

## 5. Sau lần phát hành đầu (đến 28/02/2027)

Các hạng mục dời phạm vi theo [PRD](./01-prd.md) mục 13.1: thực thi retention cho các nhóm ngoài đơn ứng tuyển và trang Retention, ẩn danh/xóa dữ liệu ngoài hồ sơ thành viên, các trang con `/admin/system/*` của khu vận hành (trang Hệ thống `/admin/system` có từ đầu), bước xác minh tăng cường cho biểu mẫu công khai.

## 6. Chưa cam kết

- Tích hợp tài khoản UMT hoặc đăng nhập một lần.
- Ứng dụng di động riêng.
- Quản lý công việc ngoài phạm vi `BR-15`, quản lý source code hoặc thay thế UMTOJ.
- Quản lý tài chính ngoài sổ thu chi (`YEAR-08`).
- Tích hợp tên đối tác khi APC chưa cung cấp dữ liệu được phép công bố.

## 7. Quy tắc đưa chức năng vào triển khai

Một chức năng chỉ chuyển sang `Ready for development` khi có chủ sở hữu nghiệp vụ, dữ liệu đầu vào, quyền truy cập, trạng thái lỗi và tiêu chí nghiệm thu. Không coi nội dung mẫu trong bản thiết kế là dữ liệu thật.
