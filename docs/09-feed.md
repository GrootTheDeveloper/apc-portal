# Bảng tin thành viên

Quyết định của trưởng dự án (12/2026), chưa nằm trong PRD. Route: `/portal/feed` (`PAGE-MEM-18`), API: `/portal/feed*`.

## Quy tắc

- **Ai đăng:** BOARD đăng cho Toàn CLB hoặc một ban bất kỳ. `DEPARTMENT_MANAGER` chỉ đăng cho ban mình quản lý. Thành viên thường chỉ xem, thích, bình luận. Cựu thành viên không vào Bảng tin.
- **Ai xem:** bài Toàn CLB: mọi thành viên đã đăng nhập. Bài một ban: thành viên thuộc ban đó, quản lý ban đó và BOARD. Bài ngoài phạm vi trả 404, không trả 403.
- **Nội dung:** bài tối đa 2000 ký tự, bình luận tối đa 500 ký tự, văn bản thuần (không HTML, hiển thị bằng React, giữ xuống dòng). Người đăng sửa được bài của mình nhưng không đổi phạm vi nhận.
- **Bài gắn sự kiện:** bài có thể kèm một sự kiện để người xem giữ chỗ ngay. Sự kiện ngoài phạm vi của người xem thì không trả ra.
- **Bài từ website:** bài công khai trên website có thể hiện thành một thẻ ở Bảng tin. Mỗi bài website chỉ có một thẻ; gỡ hoặc lưu trữ bài thì ẩn thẻ.
- **Trang đầu:** Bảng tin là trang mở ra sau khi đăng nhập (`MEM-01`). Cạnh các bài có sự kiện sắp tới, sự kiện mình phụ trách, việc mình đang nhận và thẻ Bắt đầu cho người mới.
- **Ảnh:** mỗi bài tối đa một ảnh (`FEED_IMAGE`, do chính người đăng tải lên). Ảnh chỉ xem được qua `GET /portal/feed/:id/image`, cùng phạm vi xem với bài; tệp chưa quét xong thì chưa hiện.
- **Bình luận:** trả lời một cấp (trả lời một trả lời thì gắn vào bình luận gốc), thích được từng bình luận. Bình luận gốc bị ẩn thì các trả lời của nó cũng không hiện và không được đếm.
- **Ghim:** chỉ BOARD, tối đa 3 bài ghim cùng lúc cho mỗi phạm vi (Toàn CLB, hoặc từng ban). Bài ghim hiện trước, ở dải "Quan trọng".
- **Ẩn và hiện lại:** người đăng hoặc BOARD ẩn bài rồi hiện lại được. Bình luận đã ẩn thì BOARD hoặc quản lý ban của bài hiện lại được. Tác giả chỉ tự hiện lại bài, bình luận do chính mình ẩn (`hiddenById`). Ẩn bài thì bỏ ghim luôn. Người hiện lại được thấy một dòng mờ ở chỗ cũ, người khác không thấy gì.
- **Xóa:** không xóa vật lý. Bài chuyển `ARCHIVED` bởi người đăng hoặc BOARD. Bình luận chuyển `HIDDEN` bởi chính tác giả, BOARD hoặc quản lý ban của bài.
- **Audit:** đăng bài, sửa, ẩn, hiện lại, lưu trữ, ghim/bỏ ghim, ẩn và hiện lại bình luận. Không gửi email.
- **Chống lạm dụng:** thích và bình luận giới hạn 30 lượt/phút. Thích là bật/tắt, mỗi người một lượt mỗi bài; web gửi `{ liked }` nói rõ muốn thích hay thôi, để bấm lại lúc mạng chập chờn không thành bỏ thích.
- **Dữ liệu cá nhân (B5):** tài khoản rời CLB (`INACTIVE`/`LEFT`) hoặc đã ẩn danh (yêu cầu xóa `DELETION` đã `COMPLETED`) vẫn giữ bài và bình luận, nhưng tên hiển thị là "Thành viên đã rời CLB" và lượt thích không tính. Cựu thành viên (`ALUMNI`) vẫn hiện tên. Việc này tính lúc đọc, quy trình ẩn danh không sửa bài/bình luận.

## Chuông

- Bảng `MemberNotice` chỉ lưu loại và tham chiếu, chữ dựng lúc đọc. Mảng nào cần báo thì gọi `notify(tx, { type, refId, userIds, actorId })` (`src/modules/notices/notify.ts`) trong transaction của thao tác. Báo lại cùng một đối tượng thì dòng cũ thành chưa đọc.
- `GET /portal/notifications` kiểm lại quyền xem ở mỗi lần đọc: bài đã ẩn, sự kiện ngoài phạm vi, giấy đã thu hồi thì thông báo không hiện và không đếm. Chỉ xét 100 thông báo mới nhất.
- Có tám loại: trả lời bình luận, bài mới của ban, đổi giờ, hủy sự kiện, lời mời lên trang Gương mặt, giấy đã sẵn sàng, yêu cầu dữ liệu đã xử lý, việc mới được giao.

## Thẻ quanh Bảng tin

- `GET /portal/me/home` gộp mọi thẻ của người xem. Tên bạn không muốn lên ảnh chỉ trả cho người quản lý sự kiện đó; thành viên chưa trả lời câu hỏi đăng ảnh cũng tính là không.
- Thẻ Bắt đầu hiện khi `User.onboarding` có giá trị (đặt lúc tạo tài khoản), tới khi đủ bước hoặc quá 30 ngày kể từ lúc tạo tài khoản. Câu trả lời về đăng ảnh ghi thành đồng ý `EVENT_MEDIA`.
- Chấm cảm nhận sau buổi không ghi ai chấm, kể cả trong nhật ký.

## Dữ liệu

`FeedPost`, `FeedComment` (`parentId` là bình luận gốc), `FeedLike` (unique `postId + userId`), `FeedCommentLike` (unique `commentId + userId`). Xem `apps/api/docs/erd-core-schema.md`.
