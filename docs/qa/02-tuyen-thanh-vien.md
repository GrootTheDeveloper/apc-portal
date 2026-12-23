# Kịch bản kiểm tra: Tuyển thành viên (02-tuyen-thanh-vien)

## Danh sách kịch bản

### KB-02-01. Xem trang tuyển thành viên
- Chức năng: R1 · Luồng: FLOW-03 · Nghiệm thu: AC-02
- Tài khoản: không đăng nhập
- Chuẩn bị: dữ liệu mẫu đã có đợt tuyển đang mở

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở http://localhost:5173/recruitment | Hiển thị đợt tuyển đang mở: các mốc, các ban đang tìm người và nút **Nộp đơn gia nhập APC** |
| 2 | Kiểm tra khi đợt tuyển chưa mở hoặc đã đóng | **Không** có nút **Nộp đơn gia nhập APC**; thay bằng **Nhắc mình khi mở** hoặc **Nhắc mình đợt sau** |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-02-02. Nộp đơn tuyển thành viên hợp lệ
- Chức năng: R3 · Luồng: FLOW-04 · Nghiệm thu: AC-02
- Tài khoản: không đăng nhập

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở `/recruitment`, bấm **Nộp đơn gia nhập APC** | Mở form nộp đơn tuyển |
| 2 | Điền email ungvien1@example.com, MSSV và các trường hợp lệ, bấm **Tiếp tục**, trả lời câu hỏi, **chưa** tick ô đồng ý | Nút **Gửi đơn** chưa bấm được, có dòng nhắc đánh dấu ô đồng ý |
| 3 | Tick ô đồng ý, bấm **Gửi đơn** | Gửi đơn thành công, hiện màn đã nhận đơn kèm mã hồ sơ |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-02-03. Nộp đơn trùng email trong cùng đợt
- Chức năng: R3 · Luồng: FLOW-04 · Nghiệm thu: AC-02
- Tài khoản: không đăng nhập
- Chuẩn bị: đã chạy KB-02-02 (đã nộp một đơn bằng ungvien1@example.com)

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở `/recruitment`, bấm **Nộp đơn gia nhập APC** | Mở form nộp đơn tuyển |
| 2 | Điền email ungvien1@example.com, các trường khác hợp lệ, tick ô đồng ý, bấm **Gửi đơn** | Không tạo đơn mới; hiện khung "Không tạo thêm đơn mới", không nói email hay MSSV bị trùng; dữ liệu đã nhập vẫn còn trên form |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |

---

### KB-02-04. Tra cứu đơn tuyển thành viên
- Chức năng: R4 · Luồng: FLOW-04
- Tài khoản: không đăng nhập

| # | Thao tác | Kết quả phải thấy |
| --- | --- | --- |
| 1 | Mở `/lookup`, nhập mã hồ sơ vừa nhận ở KB-02-02 và email đã nộp, bấm **Xem** | Hiển thị tình trạng hồ sơ và các bước của đơn |
| 2 | Nhập một mã tra cứu không tồn tại hoặc sai định dạng, bấm **Xem** | Hiện thông báo chung, không cho biết sai email hay sai mã hồ sơ |

| Ngày chạy | Người chạy | Kết quả | Issue |
| --- | --- | --- | --- |
| | | | |
