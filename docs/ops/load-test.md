# Báo cáo kiểm thử tải APC Portal (Q6)

> Mới có kết quả **local**. PERF-01, PERF-02, PERF-03 nghiệm thu trên **staging** nên chưa kết luận được; phần staging bên dưới để trống chờ O4.

## 1. Kịch bản

`load/portal.js` chạy đồng thời **20 người dùng ảo (VU)** trong **10 phút**. Mỗi người dừng 2–5 giây giữa các trang để đọc.

- **14 VU xem trang công khai:** trang chủ, danh sách và chi tiết tin tức, sự kiện, dự án; tìm kiếm ở vòng cách vòng.
- **4 VU thành viên:** đăng nhập một lần bằng `member.a`, `member.b` rồi giữ phiên; xem dashboard (hồ sơ, vai trò, hoạt động), sự kiện nội bộ, tài liệu nội bộ.
- **2 VU nộp đơn và đăng ký sự kiện:** mỗi người một đơn và một đăng ký mỗi phút, dữ liệu giả `@example.com`.

Không nới giới hạn tần suất của API. Cả 20 VU ra từ một IP nên nhịp được tính theo tổng:

| Thao tác | Giới hạn API mỗi IP | Kịch bản gọi |
| --- | --- | --- |
| Đăng nhập | 20 lượt/phút | 4 lượt cả lần chạy |
| Tìm kiếm | 60 lượt/phút | khoảng 30 lượt/phút trở xuống |
| Nộp đơn | 100 lượt/15 phút | khoảng 20 lượt/10 phút |
| Đăng ký sự kiện | 150 lượt/15 phút | khoảng 20 lượt/10 phút |

## 2. Chuẩn bị và chạy

1. Đợt tuyển `round-open` (đổi bằng `ROUND_SLUG`) phải đang mở và **có ít nhất một ban**. Dữ liệu `db:seed` hiện không gắn ban cho đợt này: vào trang quản trị gắn ban trước khi chạy, nếu không mọi đơn bị trả 422.
2. Sự kiện `event-upcoming` (đổi bằng `EVENT_SLUG`) phải còn ít nhất 20 chỗ. Dữ liệu mẫu chỉ có 40 chỗ nên chạy lại nhiều lần phải tăng số chỗ hoặc seed lại từ đầu.
3. Mỗi lượt nộp/đăng ký gửi một email (khoảng 40 thư mỗi lần chạy). Trỏ SMTP vào Mailpit trong lúc đo để không tốn hạn mức Brevo và không gửi thư tới địa chỉ giả.
4. Hai lần chạy cách nhau ít nhất 15 phút.

```bash
# Staging
docker run --rm -i -e BASE_URL=https://<staging> -e SEED_PASSWORD=<mật khẩu> grafana/k6 run - < load/portal.js
# Local (API cổng 3000, web cổng 5173)
docker run --rm -i grafana/k6 run - < load/portal.js
```

Local, web phải nhận tên máy `host.docker.internal`: đặt `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=host.docker.internal` khi bật Vite. Chạy ngắn để thử: thêm `-e DURATION=1m`.

## 3. Kết quả local

Chạy đủ 10 phút ngày 17/12/2026 (21:47–21:57) trên laptop Windows 11 (Ryzen 5 5600H, RAM 16 GB, có tiến trình khác chạy cùng), k6 v2.4.0 trong Docker Desktop. API chạy bằng `tsx`, web là bản build qua `vite preview`, database mẫu riêng, đã gắn ban cho `round-open`. Không nới giới hạn API.

| Chỉ số | Ngưỡng | Kết quả local | Đánh giá |
| --- | --- | --- | --- |
| Trang công khai, p95 | ≤ 2,5 giây | 41,88 ms | Trong ngưỡng |
| Thao tác nghiệp vụ, p95 | ≤ 3 giây | 100,59 ms | Trong ngưỡng |
| Tỷ lệ lỗi | 0% | **0,65%** (21/3207 request) | **Chưa đạt** |
| Tổng số request | | 3207 (5,1 request/giây) | |

- 19 lỗi là `dial: i/o timeout`: k6 không mở được kết nối TCP từ container tới `host.docker.internal:5173`. Chưa xác định nguyên nhân (nghi lớp mạng Docker Desktop hoặc máy đang tải nặng, chưa kiểm chứng).
- 2 lỗi là **API trả 500** ở `GET /public/events` lúc 21:49:35: Prisma `P2028`, không mở được transaction trong 2 giây. Phía database hoặc máy bị nghẽn lúc đó, chưa rõ vì sao; phải theo dõi khi chạy staging.
- Request hết giờ kết nối được k6 tính thời gian 0 ms, nên p95 ở trên không phản ánh thời gian chờ của 19 request này.
- Đăng nhập, tìm kiếm, nộp đơn và đăng ký đều thành công 100%, không lượt nào chạm giới hạn tần suất.
- Không đo tài nguyên máy trong lần chạy này.

## 4. Kết quả staging

| Thuộc tính | Giá trị |
| --- | --- |
| Ngày chạy | |
| Địa chỉ staging | |
| Tag image web, API | |

| Chỉ số | Ngưỡng nghiệm thu | Kết quả | Đánh giá |
| --- | --- | --- | --- |
| Trang công khai, p95 (`public_page_duration`) | ≤ 2,5 giây (PERF-01) | | |
| Thao tác nghiệp vụ, p95 (`business_op_duration`) | ≤ 3 giây (PERF-02) | | |
| Tỷ lệ lỗi (`http_req_failed`) | 0% ở 20 VU (PERF-03) | | |
| Tổng số request (`http_reqs`) | | | |

Tài nguyên máy chủ do `TECH_ADMIN` ghi từ Netdata trong lúc chạy:

| Tài nguyên | Bình thường | Đỉnh khi chạy 20 VU | Ghi chú |
| --- | --- | --- | --- |
| CPU (%) | | | |
| RAM | | | |
| Swap | | | |
| Số tiến trình (PID) | | | |
| I/O ổ đĩa | | | |
| Dung lượng lưu trữ trống | | | |

## 5. Kết luận và ngưỡng cảnh báo (O5)

Điền sau khi có số liệu staging: đạt hay chưa đạt từng mục PERF-01, PERF-02, PERF-03 (chưa đạt thì kèm số Issue), và ngưỡng CPU, RAM, độ trễ đề xuất cho Đặng Phúc An Khang. Không lấy số liệu local để đặt ngưỡng.
