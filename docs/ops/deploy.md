# Runbook: triển khai

> Repository công khai: chỉ dùng giá trị mẫu. Không ghi secret, địa chỉ IP, tên người thật vào đây.

Người thực hiện: `TECH_ADMIN`. Merge vào `main` chỉ tạo image; staging và production chỉ đổi khi chạy workflow tay.

| | Production | Staging |
| --- | --- | --- |
| Thư mục trên VPS | `/srv/apc` | `/srv/apc-staging` |
| Compose project | `apc-production` | `apc-staging` |
| Cổng web / API (chỉ 127.0.0.1) | 8080 / 3000 | 8180 / 3100 |
| `EDGE_SUBNET` / `EDGE_GATEWAY` | 172.30.10.0/24 / 172.30.10.1 | 172.30.20.0/24 / 172.30.20.1 |

## Triển khai một bản

1. CI trên `main` xanh (gồm job `publish`). Lấy SHA commit đủ 40 ký tự.
2. Thông báo trong nhóm; nếu có migration thì chạy sao lưu trước (`restore.md`).
3. GitHub → Actions → **Deploy staging** → nhập SHA. Workflow kéo image, chạy migration, health check, test giao diện rồi ghi dấu đã qua staging.
4. Thử tay trên staging: đăng nhập, xem sự kiện, nộp đơn, nhận email.
5. **Deploy production** → nhập **đúng SHA đó**. SHA chưa qua staging bị từ chối.
6. Kiểm tra `https://<tên miền>/api/health`, đăng nhập, xem `docker compose ... logs api`.
7. Dừng staging: `cd /srv/apc-staging && IMAGE_TAG=$(cat current-tag) docker compose -f compose.prod.yaml stop`.

Health check lỗi thì `deploy.sh` tự quay lại tag trước và workflow đỏ. Migration lỗi thì ứng dụng vẫn chạy bản cũ; xem [rollback.md](./rollback.md). Có migration chờ chạy thì script chụp database vào `pre-migrate.dump` (quyền 600, chỉ giữ bản gần nhất): **xóa file này sau khi xác nhận bản mới ổn**, vì nó chứa dữ liệu cá nhân chưa mã hóa.

Kết quả mỗi lượt nằm ở lịch sử Actions, `deploy.log` trên VPS và nhật ký loại `OPERATIONS` trong database.

GitHub lỗi: chạy trên VPS `./deploy.sh deploy <SHA> <tên đăng nhập GitHub>` sau khi `docker login ghcr.io`.

## Dựng VPS lần đầu

1. Ubuntu 24.04 LTS, 2 vCPU / 4 GB. `apt update && apt full-upgrade`; bật `unattended-upgrades`. Tạo swap 2 GB.
2. SSH: chỉ dùng key (`PasswordAuthentication no`, `PermitRootLogin no`), tạo user `deploy` thuộc nhóm `docker` (tương đương quyền root, key riêng cho CI).
3. Tường lửa DigitalOcean: mở công khai 80, 443; cổng 22 chỉ cho danh sách địa chỉ được phép. Dùng tường lửa của nhà cung cấp vì cổng Docker mở bỏ qua `ufw`. Runner của GitHub có IP thay đổi nên workflow thêm đúng IP của nó vào luật cổng 22 rồi gỡ khi xong; token chỉ có quyền `firewall:update`. Workflow bị hủy giữa chừng thì kiểm tra và gỡ luật còn sót.
4. Cài `chrony`, `nginx`, `certbot`, Docker Engine kèm plugin Compose. `chronyc tracking` phải báo `Leap status : Normal`.
5. Log container giữ 30 ngày: tạo `/etc/systemd/journald.conf.d/apc.conf` gồm `[Journal]`, `Storage=persistent`, `MaxRetentionSec=30day`, `SystemMaxUse=2G`; `systemctl restart systemd-journald`. Log Nginx: đổi `rotate 14` thành `rotate 30` trong `/etc/logrotate.d/nginx`.
6. Tạo `/srv/apc` và `/srv/apc-staging` (chủ sở hữu `deploy`, thư mục 755 để Nginx đọc được trang bảo trì). Mỗi nơi một `.env` theo `ops/env.example`, `chmod 600`, secret khác nhau.
7. Nginx:
   ```sh
   rm /etc/nginx/sites-enabled/default
   cp ops/nginx/apc-http.conf /etc/nginx/conf.d/
   cp ops/nginx/apc-headers.conf /etc/nginx/snippets/
   mkdir -p /var/www/certbot
   # Lấy chứng chỉ lần đầu khi Nginx còn tắt, sau đó chuyển sang webroot để gia hạn không gián đoạn.
   systemctl stop nginx
   certbot certonly --standalone -d portal.example.edu.vn
   ops/nginx/render.sh portal.example.edu.vn /srv/apc 8080 3000 > /etc/nginx/sites-available/apc
   ln -s /etc/nginx/sites-available/apc /etc/nginx/sites-enabled/apc
   nginx -t && systemctl start nginx
   certbot reconfigure --cert-name portal.example.edu.vn --webroot -w /var/www/certbot --deploy-hook 'systemctl reload nginx'
   certbot renew --dry-run
   ```
   Staging làm tương tự với `/srv/apc-staging 8180 3100`.
8. Từ máy ngoài danh sách cho phép: cổng 22, 5432, 3310, 3000, 8080 đều không kết nối được.

## Secrets

GitHub → Settings → Environments, tạo `staging` và `production`, chỉ cho nhánh `main`; `production` bật người duyệt là `TECH_ADMIN`.

| Tên | Môi trường |
| --- | --- |
| `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS` | cả hai |
| `DO_FIREWALL_TOKEN`, `DO_FIREWALL_ID` | cả hai |
| `SEED_PASSWORD`, `SEED_TOTP_SECRET`, biến `STAGING_URL` | staging |

Thiếu secret thì workflow dừng ngay và liệt kê tên còn thiếu. Secret của ứng dụng (database, SMTP, R2, TOTP) chỉ nằm trong `.env` trên VPS.

## Seed staging

Chỉ staging, chỉ dữ liệu giả. `.env` của staging có `ALLOW_SEED=true`, `SEED_PASSWORD`, `SEED_TOTP_SECRET` riêng:

```sh
docker exec apc-staging-api-1 node dist/db/seed.js
```

Lần đầu staging chưa có dữ liệu nên test giao diện của workflow sẽ đỏ: seed xong rồi chạy lại workflow. Production chạy [bootstrap.md](./bootstrap.md), không seed.
