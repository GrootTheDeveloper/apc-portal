# Runbook: mất quyền quản trị

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Không tự sửa vai trò hay mật khẩu bằng SQL: bỏ qua nhật ký và kiểm soát hai người.

| Tình huống | Cách xử lý |
| --- | --- |
| Quên mật khẩu | `BOARD` khác đặt lại ở `/admin/accounts` |
| Mất điện thoại, còn mã khôi phục | Đăng nhập bằng một mã khôi phục, thiết lập lại 2 lớp và tạo bộ mã mới |
| Mất cả hai | Quy trình khôi phục 2 lớp (B6): một `BOARD` xác nhận danh tính trực tiếp hoặc gọi video, một `TECH_ADMIN` thực hiện. Không ai tự đặt lại cho mình |
| Còn một `BOARD` hoặc một `TECH_ADMIN` | Cấp người thứ hai ngay ở trang phân quyền, không chờ hết nhiệm kỳ |
| Vai trò hết hạn | `BOARD` còn hiệu lực gia hạn hoặc cấp người kế nhiệm |
| Bootstrap chưa kích hoạt xong | Chạy lại theo [bootstrap.md](./bootstrap.md) |

## Không còn BOARD nào đăng nhập được

1. Mở sự cố mức cao; trưởng dự án và Ban Chủ nhiệm xác nhận bằng văn bản người được khôi phục.
2. Sao lưu database.
3. Lệnh bootstrap từ chối chạy khi hai tài khoản bootstrap đã kích hoạt, đúng theo thiết kế. Khôi phục cần một thay đổi có review: viết lệnh một lần trong PR, ghi `audit(...)`, thử trên staging, chạy từ console VPS với hai người cùng có mặt.
4. Thu hồi mọi phiên của tài khoản liên quan, yêu cầu đổi mật khẩu và thiết lập 2 lớp, ghi sổ sự cố.

## Mất quyền vào VPS hoặc GitHub

Dùng console của nhà cung cấp để thêm khóa SSH mới. Tài khoản nhà cung cấp và tổ chức GitHub phải luôn có hai người giữ quyền, bật 2 lớp, lưu mã khôi phục tách nơi.
