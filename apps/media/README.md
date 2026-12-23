# Dịch vụ ảnh (`apps/media`)

Nhận một ảnh tải lên, trả các bản WebP nhỏ hơn và một bản JPEG để dán link, đã xoay đúng chiều và không còn thông tin đi kèm (EXIF, tọa độ GPS, XMP, hồ sơ màu). Chỉ API gọi, trong mạng nội bộ; không ghi đĩa, không log nội dung ảnh.

## Giao tiếp

| Yêu cầu | Trả về |
| --- | --- |
| `GET /health` | `{"status":"ok"}` |
| `POST /v1/images`, thân là byte ảnh JPEG, PNG, WebP hoặc GIF | `{"width":1600,"height":1200,"variants":[{"width":160,"height":120,"data":"<WebP base64>"}, …],"share":"<JPEG base64>"}` |

- Các bản rộng 160 (ảnh đại diện nhỏ), 480, 960, 1200 (ảnh rộng cả màn điện thoại), 1600, xếp tăng dần, không bao giờ rộng hơn ảnh gốc. Bản cuối là ảnh chính, `width`/`height` là cỡ của nó. Ảnh gốc rộng 1122 thì có 160, 480, 960, 1122.
- `share` là ảnh khi dán link: JPEG vì nhiều ứng dụng nhắn tin chưa đọc được WebP, cạnh dài tối đa 1200, nền trong suốt thành trắng.
- Ảnh động (GIF, WebP) chỉ giữ khung đầu tiên. API không gửi GIF sang đây mà lưu nguyên bản.
- Ảnh Display P3 của điện thoại được đổi về sRGB trước khi bỏ hồ sơ màu, để màu không bị nhạt đi.

| Lỗi | Khi nào |
| --- | --- |
| 422 `invalid_image` | Không giải mã được |
| 422 `too_many_pixels` | Quá 40 triệu điểm ảnh; đọc từ phần đầu tệp, chưa giải mã |
| 413 `too_large` | Quá 20 MB; xem `Content-Length`, chưa đọc thân |
| 503 `busy` | Chờ quá 10 giây chưa tới lượt |
| 504 `timeout` | Xử lý quá 20 giây |

Tối đa hai ảnh một lúc. Ảnh giải mã ra hơn 60 MB (khoảng 20 triệu điểm) chạy một mình. API nhận 422 thì báo người dùng, mọi lỗi khác thì lưu ảnh nguyên bản, ghi cảnh báo và gửi lại sau (`apps/api/src/modules/files/media.ts`).

## Chạy và kiểm

```bash
node scripts/compose.mjs --profile media up -d --build media   # rồi đặt MEDIA_URL=http://127.0.0.1:8090 trong .env
```

Có Rust thì chạy `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` trong thư mục này. Không có Rust thì dùng Docker, từ gốc repo:

```bash
docker run --rm -v "$PWD/apps/media:/w" -w /w -e CARGO_TARGET_DIR=/tmp/target rust:1.100-alpine \
  sh -c "rustup component add clippy rustfmt && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked"
```

Nâng phiên bản Rust thì sửa cả `Dockerfile` và job `media` trong `.github/workflows/ci.yml`.

## Số đo (22/12/2026)

Máy đo: Core i5-12400F, Docker Desktop, container giới hạn **1 CPU**. VPS chậm hơn nên thời gian sẽ dài hơn. RAM đọc từ `VmRSS` (đang dùng) và `VmHWM` (cao nhất) của tiến trình, khởi động lại container trước mỗi dòng.

Ảnh đo do `examples/sample.rs` sinh (chi tiết nhiều cỡ, nhiễu, EXIF xoay 90 độ), không dùng ảnh người thật. Bản lũy tiến tạo từ ảnh đó bằng `cjpeg -progressive -sample 1x1`, là kiểu JPEG tốn RAM nhất.

| Trường hợp | RAM cao nhất | Thời gian mỗi ảnh |
| --- | --- | --- |
| Lúc nghỉ, vừa khởi động | 0,9 MB | |
| Lúc nghỉ, sau khi xử lý ảnh | 2,3 MB | |
| 12 triệu điểm (4000 x 3000) | 67 MB | 0,35 đến 0,40 giây |
| Hai ảnh 12 triệu điểm cùng lúc | 133 MB | 0,69 giây |
| Hai ảnh 20 triệu điểm cùng lúc | 189 MB | 0,72 giây |
| Hai ảnh 20 triệu điểm, lũy tiến | 352 MB | 0,86 giây |
| 40 triệu điểm | 174 MB | 0,56 giây |
| Ba ảnh 40 triệu điểm, lũy tiến, gửi cùng lúc | 371 MB | 0,66 giây, lần lượt từng ảnh |

Bảng trên đo trước khi có bản JPEG cho link. Đo lại 23/12/2026, bản này thêm khoảng 0,04 giây mỗi ảnh và nặng chừng 80 KB.

Vì vậy `compose.prod.yaml` đặt `mem_limit: 512m`, `cpus: 1`. Image nặng 5,9 MB.

| Ảnh | Trước | Bản 480 | Bản 960 | Ảnh chính |
| --- | --- | --- | --- | --- |
| Tự sinh, 12 triệu điểm | 1.771 KB | 6 KB | 16 KB | 32 KB (rộng 1600) |
| Tự sinh, 40 triệu điểm | 5.903 KB | 12 KB | 25 KB | 51 KB (rộng 1600) |
| `workshop.jpg` có sẵn của web, 1122 x 1402 | 198 KB | 36 KB | 81 KB | 97 KB (rộng 1122) |
| `hackathon.jpg` có sẵn của web, 1200 x 800 | 156 KB | 23 KB | 56 KB | 75 KB (rộng 1200) |

Ảnh tự sinh ít cạnh sắc nên nén nhỏ hơn ảnh chụp thật; hai dòng cuối gần với thực tế hơn.

### Thêm cỡ 1200 (24/12/2026)

Điện thoại rộng 390 điểm, mật độ 3, cần ảnh rộng 1.170 điểm. Trước khi có cỡ này, trình duyệt phải lấy bản 1600. Đo trên 20 ảnh thật 1600 x 1200, máy đo đang bận việc khác nên cột thời gian lấy lần nhanh nhất trong 15 lần, rồi tính trung bình các ảnh.

| | Chưa có cỡ 1200 | Có cỡ 1200 |
| --- | --- | --- |
| Ảnh điện thoại trên phải tải | 154 KB | 96 KB |
| Thời gian xử lý một ảnh | 274 ms | 374 ms |
| RAM cao nhất, trung bình các ảnh | 21,1 MB | 21,3 MB |
| RAM cao nhất, ảnh 40 triệu điểm | 166 MB | 166 MB |

### Đã đo và không dùng

| Cách | Kết quả |
| --- | --- |
| WebP method 6 thay cho 4 | Ở cùng SSIM chỉ nhẹ hơn 2 đến 5%, thời gian nén gấp đôi (356 lên 775 ms cho năm bản) |
| Mỗi bản một luồng | Container chỉ có 1 CPU nên không nhanh hơn: 356 ms tuần tự, 372 ms nhiều luồng, RAM cao nhất thêm khoảng 20 đến 34 MB |
| Bật SSE4.1 cho libwebp | Lệch trong mức nhiễu |
| Thu nhỏ bậc thang (160 từ 480, 480 từ 960) | Bớt khoảng 2 ms mỗi ảnh |
| Giải mã JPEG thu nhỏ sẵn | Ảnh thường 40 triệu điểm giảm từ 156 xuống 30 MB, nhưng JPEG lũy tiến, loại quyết định `mem_limit`, chỉ giảm từ 113 xuống 105 MB (12 triệu điểm). Thời gian gần như cũ |

Đo lại: sinh ảnh bằng `cargo run --release --example sample -- 4000 3000 anh.jpg`, đo thời gian, RAM, cỡ từng bản bằng `cargo run --release --example bench -- anh.jpg`. Đo cả lượt gọi: `curl -H 'Expect:' --data-binary @anh.jpg http://127.0.0.1:8090/v1/images`.
