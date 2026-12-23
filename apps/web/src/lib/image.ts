// Các cỡ mà dịch vụ ảnh (apps/media) lưu cho mỗi ảnh tải lên. API nhận `?w=` và trả bản nhỏ nhất đủ rộng.
const WIDTHS = [160, 480, 960, 1200, 1600]

// Ảnh có sẵn trong public/assets/home/photos: bề rộng bản đầy đủ. Mỗi ảnh có thêm `<tên>.webp`, `<tên>-800.webp` và `<tên>-320.webp`.
const PHOTOS: Record<string, number> = { award: 1200, contest: 900, demoday: 900, hackathon: 1200, hero: 1920, login: 1122, teamwork: 900, techtalk: 1200, training: 1200, workshop: 900 }

/**
 * Thuộc tính `src`, `srcSet`, `sizes` cho ảnh hiện trên trang; dùng `<img {...uploadedImage(url, '320px')} />`.
 * `sizes` là bề rộng ảnh chiếm trên màn. Ảnh có sẵn của trang chủ có ba cỡ WebP; ảnh khác giữ nguyên.
 */
export function uploadedImage(src: string, sizes: string) {
  const photo = /^(\/assets\/home\/photos\/(\w+))\.jpg$/.exec(src)
  const full = photo && PHOTOS[photo[2]!]
  if (full) return { src, srcSet: `${photo[1]}-320.webp 320w, ${photo[1]}-800.webp 800w, ${photo[1]}.webp ${full}w`, sizes }
  if (!src.startsWith('/api/')) return { src }
  const at = (width: number) => `${src}${src.includes('?') ? '&' : '?'}w=${width}`
  return { src: at(960), srcSet: WIDTHS.map((width) => `${at(width)} ${width}w`).join(', '), sizes }
}
