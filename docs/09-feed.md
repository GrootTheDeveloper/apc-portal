# Bảng tin thành viên

Quyết định của trưởng dự án (12/2026), chưa nằm trong PRD. Route: `/portal/feed` (`PAGE-MEM-18`), API: `/portal/feed*`.

## Quy tắc

- **Ai đăng:** BOARD đăng cho Toàn CLB hoặc một ban bất kỳ. `DEPARTMENT_MANAGER` chỉ đăng cho ban mình quản lý. Thành viên thường chỉ xem, thích, bình luận.
- **Ai xem:** bài Toàn CLB: mọi thành viên đã đăng nhập. Bài một ban: thành viên thuộc ban đó, quản lý ban đó và BOARD. Bài ngoài phạm vi trả 404, không trả 403.
- **Nội dung:** bài tối đa 2000 ký tự, bình luận tối đa 500 ký tự, văn bản thuần (không HTML, hiển thị bằng React, giữ xuống dòng). Chưa có ảnh trong bản đầu.
- **Ghim:** chỉ BOARD, tối đa 3 bài ghim cùng lúc cho mỗi phạm vi (Toàn CLB, hoặc từng ban). Bài ghim hiện trước.
- **Xóa:** không xóa vật lý. Bài chuyển `ARCHIVED` bởi người đăng hoặc BOARD. Bình luận chuyển `HIDDEN` bởi chính tác giả, BOARD hoặc quản lý ban của bài.
- **Audit:** đăng bài, lưu trữ, ghim/bỏ ghim, ẩn bình luận. Không gửi email.
- **Chống lạm dụng:** thích và bình luận giới hạn 30 lượt/phút. Thích là bật/tắt, mỗi người một lượt mỗi bài.
- **Dữ liệu cá nhân (B5):** tài khoản rời CLB (`INACTIVE`/`LEFT`) hoặc đã ẩn danh (yêu cầu xóa `DELETION` đã `COMPLETED`) vẫn giữ bài và bình luận, nhưng tên hiển thị là "Thành viên đã rời CLB" và lượt thích không tính. Việc này tính lúc đọc, quy trình ẩn danh không sửa bài/bình luận.

## Dữ liệu

`FeedPost`, `FeedComment`, `FeedLike` (unique `postId + userId`). Xem `apps/api/docs/erd-core-schema.md`.
