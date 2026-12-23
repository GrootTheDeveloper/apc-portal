// Các cỡ mà dịch vụ ảnh (apps/media) lưu cho mỗi ảnh tải lên. API nhận `?w=` và trả bản nhỏ nhất đủ rộng.
const WIDTHS = [480, 960, 1600]

/**
 * Thuộc tính `src`, `srcSet`, `sizes` cho ảnh hiện trên trang; dùng `<img {...uploadedImage(url, '320px')} />`.
 * `sizes` là bề rộng ảnh chiếm trên màn. Ảnh có sẵn của web (`/assets/...`) và ảnh xem trước chỉ có một cỡ nên giữ nguyên.
 */
export function uploadedImage(src: string, sizes: string) {
  if (!src.startsWith('/api/')) return { src }
  return { src: `${src}?w=960`, srcSet: WIDTHS.map((width) => `${src}?w=${width} ${width}w`).join(', '), sizes }
}
