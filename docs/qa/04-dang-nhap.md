# Kịch bản kiểm tra: Đăng nhập & Xác thực (04-dang-nhap)

## Danh sách kịch bản

### KB-04-01. Đăng nhập thành công với tài khoản hợp lệ
- Chức năng: A2 · Luồng: FLOW-10 · Nghiệm thu: AC-03
- Tài khoản: tài khoản mẫu hợp lệ (ví dụ: member.a)

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở trang http://localhost:5173/login | Hiển thị form đăng nhập với ô Email và ô Mật khẩu |
| 2 | Nhập thông tin tài khoản hợp lệ, bấm **Đăng nhập** | Đăng nhập thành công, mở Bảng tin (thanh địa chỉ `/portal/feed`) |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-02. Sai email hoặc mật khẩu (Chính sách bảo mật thông tin)
- Chức năng: A2, A4 · Luồng: FLOW-10 · Nghiệm thu: SEC-08
- Tài khoản: không đăng nhập

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Nhập email không có tài khoản, bấm **Đăng nhập** | Hiện câu "Email hoặc mật khẩu chưa khớp, bạn kiểm tra lại nhé…" (SEC-08), không nói sai email hay sai mật khẩu |
| 2 | Nhập `member.a@example.com` với mật khẩu sai, bấm **Đăng nhập** | Hiển thị đúng câu ở bước 1 |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-03. Khóa tài khoản sau 5 lần sai mật khẩu liên tiếp
- Chức năng: A2 · Luồng: FLOW-10
- Tài khoản: `member.b`

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở http://localhost:5173/login, nhập `member.b@example.com` với mật khẩu sai, bấm **Đăng nhập**, lặp lại đủ 5 lần | Lần nào cũng hiện cùng một câu báo sai chung như KB-04-02 |
| 2 | Nhập `member.b@example.com` với mật khẩu **đúng**, bấm **Đăng nhập** | Vẫn hiện câu báo sai chung, không vào được |
| 3 | Đăng nhập bằng `techadmin`, mở http://localhost:5173/admin/audit-logs | Có đủ các lượt đăng nhập không thành công ở bước 1 và 2 |
| 4 | Chờ hết 15 phút, đăng nhập lại bằng mật khẩu đúng | Đăng nhập thành công |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-04. Kiểm tra tài khoản pending, locked, inactive
- Chức năng: A2, A4 · Luồng: FLOW-10 · Nghiệm thu: AC-03
- Tài khoản: `locked`, `inactive`, `pending`

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Đăng nhập bằng `locked` với mật khẩu đúng | Hiện câu báo sai chung như KB-04-02, không báo tài khoản bị khóa (FLOW-10) |
| 2 | Đăng nhập bằng `inactive` với mật khẩu đúng | Hiện câu báo sai chung như KB-04-02, không báo tài khoản ngừng hoạt động |
| 3 | Đăng nhập bằng `pending` với mật khẩu đúng | Chuyển tới trang kích hoạt tài khoản `/account/activate` (AC-03) |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-05. Kiểm tra điều hướng khi chưa đăng nhập (Protected Routes)
- Chức năng: A2 · Luồng: FLOW-10
- Tài khoản: không đăng nhập

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Chưa đăng nhập, mở http://localhost:5173/portal | Chuyển tới trang đăng nhập, thanh địa chỉ là `/login?returnTo=%2Fportal` |
| 2 | Đăng nhập bằng `member.a` | Vào khu thành viên, thấy Bảng tin |
| 3 | Bấm ảnh đại diện, chọn **Đăng xuất** | Về trang chủ, thanh menu hiện lại nút **Đăng nhập** |
| 4 | Mở http://localhost:5173/admin | Chuyển tới trang đăng nhập, thanh địa chỉ là `/login?returnTo=%2Fadmin` |
| 5 | Đăng nhập bằng `manager.a` | Quay về `/admin`, thấy trang Hôm nay của ban mình |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-06. Kiểm tra phân quyền truy cập trang `/admin`
- Chức năng: A1, A2 · Nghiệm thu: AC-10
- Tài khoản: `member.a`, `board.pending`

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Chưa đăng nhập, mở http://localhost:5173/admin | Chuyển tới trang đăng nhập |
| 2 | Đăng nhập bằng `member.a` | Hiện trang "Trang này của Ban Chủ nhiệm…", kèm dòng "Bạn đang là thành viên…" và nút Về Bảng tin |
| 3 | Bấm ảnh đại diện, chọn **Đăng xuất** | Về trang chủ, thanh menu hiện lại nút **Đăng nhập** |
| 4 | Mở lại http://localhost:5173/admin | Chuyển tới trang đăng nhập |
| 5 | Đăng nhập bằng `board.pending@example.com` | Chuyển tới trang Xác minh 2 bước `/account/setup-two-factor` (vai trò chưa thiết lập 2 lớp) |
| 6 | Không thiết lập, mở http://localhost:5173/portal rồi /admin | Vẫn quay về trang thiết lập, chưa vào được khu thành viên hay quản trị (RP-13) |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-07. Kiểm tra giới hạn độ dài mật khẩu mới
- Chức năng: A4 · Nghiệm thu: SEC-11

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Thực hiện đổi mật khẩu mới có độ dài 14 ký tự | Bị hệ thống từ chối (dưới mức tối thiểu quy định) |
| 2 | Đổi mật khẩu mới có độ dài 15 ký tự hoặc 128 ký tự | Được hệ thống chấp nhận thành công |
| 3 | Đổi mật khẩu mới có độ dài 129 ký tự | Bị hệ thống từ chối (vượt quá giới hạn tối đa) |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-04-08. Nhập mã 2 bước khi đăng nhập
- Chức năng: B3 · Luồng: FLOW-10, FLOW-27 · Nghiệm thu: AC-RBAC-06
- Tài khoản: `board`

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Đăng nhập bằng `board` với mật khẩu đúng | Chuyển tới trang nhập mã `/account/two-factor` |
| 2 | Chưa nhập mã, mở http://localhost:5173/api/portal/members trên cùng trình duyệt | Trả lỗi `forbidden` (403), không có dữ liệu thành viên |
| 3 | Quay lại trang nhập mã, nhập đúng mã 6 số | Vào được khu thành viên và khu quản trị |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |
