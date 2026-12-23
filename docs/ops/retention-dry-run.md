# Chạy thử retention (dry-run)

Đếm bản ghi đã hết hạn lưu giữ theo từng nhóm ([PRD](../01-prd.md) §10.5), **không sửa hay xóa dữ liệu nghiệp vụ**; mỗi lần chạy chỉ ghi thêm một dòng nhật ký `retention.dry_run`. Riêng đơn ứng tuyển, lời mời nộp đơn và danh sách nhắc được tác vụ `retention` xử lý thật mỗi đêm (mục cuối trang); các nhóm còn lại thuộc giai đoạn sau phát hành (PRD §13.1). Code: `apps/api/src/modules/retention/service.ts`.

> Repository công khai: file này chỉ ghi số lượng. Không ghi tên, email, mã hồ sơ hay địa chỉ máy chủ.

## Chạy

- Staging/production, trong container API (thư mục `apps/api`): `node dist/scripts/retention-dry-run.js`
- Local: `pnpm --filter @apc/api retention:dry-run`
- Tự động: tác vụ `retention-dry-run` trong process API kiểm tra mỗi giờ, chạy một lần mỗi ngày theo giờ Việt Nam. Đã chạy tay trong ngày thì tác vụ bỏ qua ngày đó.

Sau khi chạy, kiểm tra nhật ký có dòng `retention.dry_run` với `actorType = SERVICE`, `serviceName = retention` và số lượng trong `metadata` khớp với bảng in ra.

| Nhóm in ra | Khóa trong `metadata` | Hết hạn khi |
| --- | --- | --- |
| Hồ sơ dự bị, không trúng tuyển hoặc đã rút | `unsuccessfulApplications` | 12 tháng sau khi đợt tuyển đóng |
| Lời mời nộp đơn chưa dùng | `unusedInvites` | Khi lời mời hết hạn |
| Câu trả lời của hồ sơ được chấp nhận | `acceptedApplications` | 12 tháng sau khi đợt tuyển đóng |
| Đăng ký sự kiện của khách | `guestRegistrations` | 12 tháng sau khi sự kiện kết thúc |
| Liên hệ của tài khoản ngừng hoạt động còn email liên hệ hoặc số Zalo | `inactiveAccounts` | 12 tháng sau khi ngừng hoạt động |
| Bản ghi gửi email | `emailDeliveries` | 90 ngày sau khi tạo |

Hồ sơ còn ở trạng thái Mới, Đang xét hoặc Phỏng vấn khi đợt đã đóng quá 12 tháng không thuộc nhóm nào nên không được đếm. Dòng đã ẩn danh, khách và người cũ đã đồng ý cho giữ liên hệ (`CONTACT_KEEP`) cũng không được đếm.

## Tác vụ mỗi đêm `retention`

Tác vụ `retention` trong process API kiểm tra mỗi giờ và làm việc một lần mỗi ngày, ở lượt đầu tiên sau 0 giờ Việt Nam (RP-20). Tất cả nằm trong một transaction, chạy lại không đổi gì thêm, xong thì ghi một dòng nhật ký `retention.run` với `actorType = SERVICE`, chỉ có số lượng:

| Khóa trong `metadata` | Việc đã làm |
| --- | --- |
| `applications` | Đơn đã có kết quả của đợt đóng quá 12 tháng: xóa email, số Zalo, câu trả lời, ghi chú, phiếu phỏng vấn, thư đi kèm và thu hồi đồng ý. Đơn đã thành tài khoản giữ lại họ tên và MSSV vì hồ sơ thành viên cũng có |
| `invites` | Lời mời nộp đơn hết hạn mà chưa dùng: xóa tên và số Zalo |
| `reminders` | Tên trong danh sách nhắc đã được nhắn từ hôm trước: xóa hẳn (REC-20) |

Email liên hệ và số Zalo của người đã rời CLB hoặc ra trường quá 12 tháng, không đồng ý cho giữ, do tác vụ `member-status` xóa mỗi giờ. Tác vụ này cũng ghi `retention.run` khi có người bị xóa, với `serviceName = member-status` và số người ở `formerMemberContacts`.

Không thấy dòng `retention.run` có `serviceName = retention` của hôm nay thì xem log API có lỗi của tác vụ `retention` không. Lượt lỗi không đổi dữ liệu, giờ sau tác vụ tự thử lại.

## Kết quả trên staging

**CHƯA CHẠY: staging chưa được dựng (chờ O4).** Phải điền bảng này trước release gate (PRD §13).

| Mục | Giá trị |
| --- | --- |
| Ngày giờ chạy (giờ Việt Nam) | _chưa có_ |
| Tag image | _chưa có_ |
| Hồ sơ không trúng tuyển hoặc đã rút | _chưa có_ |
| Câu trả lời của hồ sơ được chấp nhận | _chưa có_ |
| Đăng ký sự kiện của khách | _chưa có_ |
| Liên hệ của tài khoản ngừng hoạt động | _chưa có_ |
| Bản ghi gửi email | _chưa có_ |
| Nhật ký có dòng `retention.dry_run` khớp số lượng | _chưa có_ |

## Kết quả LOCAL (không thay cho staging)

Ngày 17/12/2026, máy phát triển, chạy từ source (không có tag image), database chỉ có dữ liệu `db:seed`: cả 5 nhóm đều **0**, vì dữ liệu mẫu chưa có bản ghi nào quá hạn. So số dòng và mã băm nội dung mọi bảng trước và sau khi chạy: chỉ `audit_logs` thay đổi (thêm 1 dòng). Việc đếm đúng bản ghi quá hạn được chứng minh bằng `retention.test.ts`, không phải bằng lần chạy này.
