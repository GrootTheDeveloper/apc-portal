# Runbook: mất đồng bộ thời gian

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Đồng hồ lệch làm mã 2 lớp sai, phiên và hạn đăng ký tính sai (FLOW-27, SEC-16). Hệ thống **không** nới cửa sổ chấp nhận mã.

1. Đo: `chronyc tracking` (`System time`, `Leap status`), `chronyc sources -v`, `timedatectl`.
2. Lệch dưới 1 giây và vẫn có nguồn đồng bộ: theo dõi tiếp.
3. `Not synchronised` hoặc lệch từ 1 giây: [bật bảo trì](./maintenance.md). Không ai đăng nhập được nên xác thực 2 lớp được tạm dừng cho đến khi đồng bộ lại.
4. Dừng API để tác vụ nền không chạy theo giờ sai: `docker stop apc-production-api-1`.
5. Sửa: `systemctl restart chrony`; không có nguồn thì kiểm tra DNS và cổng UDP 123 đi ra; rồi `chronyc makestep`.
6. `chronyc tracking` báo `Leap status : Normal` và lệch dưới 0,1 giây → `docker start apc-production-api-1`.
7. Đăng nhập thử bằng tài khoản có 2 lớp ngay sau khi tắt bảo trì; không được thì bật lại.
8. Ghi sổ sự cố: thời gian lệch, độ lệch, các thao tác nghiệp vụ trong khoảng đó (đóng đợt tuyển, kết thúc sự kiện, hết hạn vai trò) cần soát lại.
