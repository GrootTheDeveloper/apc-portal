# Kịch bản kiểm tra: Trang công khai (01-cong-khai)

## Danh sách kịch bản

### KB-01-01. Xem trang chủ
- Chức năng: C1 · Luồng: FLOW-01 · Nghiệm thu: AC-01
- Tài khoản: không đăng nhập
- Chuẩn bị: đã chạy pnpm infra:up, migrate reset và pnpm dev

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở http://localhost:5173 | Hiển thị trang chủ với ảnh đầu trang và nút **Gia nhập APC →**; cuộn xuống thấy lần lượt giá trị, hoạt động, gương mặt, sự kiện, UMTOJ, dự án, tin tức và lời mời gia nhập |
| 2 | Kiểm tra giao diện trên màn hình nhỏ (360 px) | Giao diện tự động co giãn, không bị tràn ngang (UX-01) |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-01-02. Xem danh sách và chi tiết tin tức
- Chức năng: C2 · Luồng: FLOW-02 · Nghiệm thu: AC-01
- Tài khoản: không đăng nhập
- Chuẩn bị: dữ liệu mẫu đã được nạp

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Bấm vào mục **Tin tức** trên thanh điều hướng | Mở trang danh sách các bài viết đã công bố |
| 2 | Bấm vào một bài viết bất kỳ | Mở trang chi tiết bài viết với tiêu đề, ngày đăng và nội dung đầy đủ |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-01-03. Mở bài viết, sự kiện hoặc dự án ở trạng thái Bản nháp (Draft) hoặc Lưu trữ (Archived)
- Chức năng: C2, E1, R1 · Luồng: FLOW-02
- Tài khoản: không đăng nhập
- Chuẩn bị: biết slug của bài viết, sự kiện hoặc dự án đang ở trạng thái bản nháp hoặc lưu trữ

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở danh sách tin tức / sự kiện / dự án công khai | Các mục ở trạng thái bản nháp hoặc lưu trữ không xuất hiện trong danh sách |
| 2 | Nhập trực tiếp đường dẫn (URL) của bài viết, sự kiện hoặc dự án đang ở trạng thái bản nháp/lưu trữ trên trình duyệt | Hiện trang **404** "Không tìm thấy trang" |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |
