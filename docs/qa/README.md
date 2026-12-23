# Hướng dẫn Kiểm thử & Kịch bản (QA)

## 1. Chuẩn bị trước khi chạy
- Khởi động hạ tầng: pnpm infra:up
- Xóa dữ liệu cũ và nạp dữ liệu mẫu: pnpm --filter @apc/api exec prisma migrate reset
- Chạy ứng dụng: pnpm dev

## 2. Bảng tài khoản mẫu
Dữ liệu mẫu tạo bởi seed (D1). Đăng nhập bằng **email** dạng `<tên đăng nhập>@example.com`, ví dụ `member.a@example.com`; gõ tên đăng nhập trong bảng cũng được. Mật khẩu chung của mọi tài khoản là giá trị `SEED_PASSWORD` trong file `.env` ở gốc repo.

| Tên đăng nhập | Vai trò | Trạng thái | Ban | Ghi chú |
| --- | --- | --- | --- | --- |
| `board` | `BOARD` | `ACTIVE` | — | Ban Chủ nhiệm |
| `techadmin` | `TECH_ADMIN` | `ACTIVE` | — | Quản trị hệ thống |
| `board.pending` | `BOARD` | `ACTIVE` | — | Vai trò `PENDING`, chưa thiết lập 2 lớp |
| `manager.a` | `DEPARTMENT_MANAGER` | `ACTIVE` | Ban A | Trưởng ban A |
| `manager.b` | `DEPARTMENT_MANAGER` | `ACTIVE` | Ban B | Trưởng ban B |
| `member.a` | `MEMBER` | `ACTIVE` | Ban A | Thành viên ban A |
| `member.b` | `MEMBER` | `ACTIVE` | Ban B | Thành viên ban B |
| `pending` | `MEMBER` | `PENDING_ACTIVATION` | Ban A | Chờ kích hoạt, phải đổi mật khẩu |
| `locked` | `MEMBER` | `LOCKED` | Ban A | Đã bị khóa |
| `inactive` | `MEMBER` | `INACTIVE` | Ban A | Đã rời CLB |
| `alumni` | `MEMBER` | `ACTIVE` | Ban A | Cựu thành viên |

## 3. Cách báo lỗi
- Tạo GitHub Issue mới tại tab **Issues** của repository với tiêu đề kèm mã kịch bản (ví dụ: [KB-02-03] Mô tả lỗi).
- Gắn nhãn **bug** và assign đúng người phụ trách mảng.
- Lỗi bảo mật tuyệt đối **không** mở Issue công khai mà nhắn trực tiếp cho trưởng dự án.

## 4. Mục lục các file kịch bản
- [01 - Trang công khai](./01-cong-khai.md)
- [02 - Tuyển thành viên](./02-tuyen-thanh-vien.md)
- [03 - Đăng ký sự kiện](./03-dang-ky-su-kien.md)
- [04 - Đăng nhập & Xác thực](./04-dang-nhap.md)
- [05 - Email & Tệp đính kèm](./05-email-tep.md)
- [06 - Quản trị & Phân quyền](./06-quan-tri.md)

## 5. Test tự động (Q2)

Một số kịch bản ở trên có bản tự động bằng Playwright trong `apps/web/e2e/*.e2e.ts`. CI chạy job `e2e` ở mỗi PR (DB trống, migrate, seed D1).

Chạy trên máy:

```bash
pnpm infra:up
pnpm --filter @apc/api db:deploy
pnpm --filter @apc/api db:seed
pnpm --filter @apc/web exec playwright install chromium
pnpm --filter @apc/web test:e2e
```

- Khi chạy local, đặt biến môi trường `SEED_PASSWORD` (và `SEED_TOTP_SECRET` nếu chạy test đăng nhập 2FA cho `board` / `techadmin`) khớp với cấu hình seed trong `.env`.

- Playwright tự bật API và web; đang chạy `pnpm dev` thì dùng luôn.
- Báo cáo HTML ở `apps/web/playwright-report/` (không commit). Mở bằng `pnpm --filter @apc/web exec playwright show-report`.
- `khoi-dung-chung.e2e.ts` thử trang `/admin/ui` chỉ có ở bản phát triển; chạy với bản build thì tệp này tự bỏ qua.

| Kịch bản | File | Trạng thái |
| --- | --- | --- |
| KB-01-02 Xem danh sách và chi tiết tin | `xem-tin.e2e.ts` | Chạy |
| KB-01-03 Bài nháp/lưu trữ ra 404 | `xem-tin.e2e.ts` | Chạy |
| Tìm kiếm công khai và giữ từ khóa URL | `tim-kiem.e2e.ts` | Chạy |
| KB-06-01 Đăng rồi gỡ bài | `nen-chung.e2e.ts` | Chạy |
| KB-06-02, KB-06-03, KB-06-06, KB-06-08 Phân quyền quản trị | `quan-tri.e2e.ts` | Chạy |
| KB-06-04 Trọn một đợt tuyển: mở đợt, nộp đơn, phỏng vấn, báo kết quả, tạo tài khoản, đăng nhập lần đầu | `tuyen-tron-dot.e2e.ts` | Chạy |
| KB-02-02 Nộp đơn hợp lệ, thiếu đồng ý | `tuyen-thanh-vien.e2e.ts` | Chạy |
| KB-02-04 Tra cứu đơn, vé bằng mã sai | `xem-lai-don-ve.e2e.ts` | Chạy |
