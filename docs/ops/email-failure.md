# Runbook: email không gửi được

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Email lỗi không làm hỏng nghiệp vụ: yêu cầu nằm trong hàng đợi `notification_deliveries`, tự thử lại sau 1, 5, 15, 60 phút, quá 5 lần thì `FAILED`.

1. Xem tình trạng ở `/admin/email-deliveries` (`TECH_ADMIN` nhập mã sự cố) hoặc:
   ```sh
   docker exec apc-production-postgres-1 psql -U apc apc_portal -c \
     'select status, "lastError", count(*), min("createdAt") from notification_deliveries group by 1,2 order by 3 desc'
   docker logs --since 1h apc-production-api-1 | grep -i email
   ```
2. Theo lỗi:
   - **Xác thực (535)**: khóa SMTP sai hoặc bị thu hồi → [secrets.md](./secrets.md).
   - **Không kết nối, hết giờ**: kiểm tra trang trạng thái Brevo và cổng 587 từ VPS. Nhà cung cấp có thể chặn cổng SMTP.
   - **Vượt hạn mức ngày**: chờ sang ngày; tránh các thao tác gửi hàng loạt.
   - **Người gửi bị từ chối**: kiểm tra `SMTP_FROM`, SPF, DKIM, DMARC của tên miền trong Brevo.
   - **`PENDING` tăng, không có lỗi**: worker dừng → khởi động lại API.
3. Sửa xong: dòng `RETRY` tự gửi. Dòng `FAILED` gửi lại ở `/admin/email-deliveries`; không sửa trực tiếp trong database.
4. Gửi thử tới một hộp thư thật, kiểm tra cả mục thư rác. Ghi sổ sự cố.
