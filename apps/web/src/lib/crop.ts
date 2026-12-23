// Tính khung cắt ảnh. Khung là một hình chữ nhật trên ảnh gốc, đơn vị là điểm ảnh của ảnh gốc.

export type Size = { width: number; height: number }
export type Point = { x: number; y: number }
export type Crop = Point & Size

/** Khung hẹp hơn mức này thì ảnh hiện ra bị mờ, nên không cho phóng quá. */
export const MIN_CROP_WIDTH = 800
const MAX_ZOOM = 4
const MAX_SIDE = 1920

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** Khung lớn nhất đúng tỉ lệ `ratio` (rộng trên cao), nằm giữa `area`. */
export function centerCrop(area: Size & Partial<Point>, ratio: number): Crop {
  const width = Math.min(area.width, area.height * ratio)
  const height = width / ratio
  return { x: (area.x ?? 0) + (area.width - width) / 2, y: (area.y ?? 0) + (area.height - height) / 2, width, height }
}

/** 1 là khung lớn nhất vừa ảnh; ảnh nhỏ thì trả 1, tức là không phóng được. */
export const maxZoom = (image: Size, ratio: number) => clamp(centerCrop(image, ratio).width / MIN_CROP_WIDTH, 1, MAX_ZOOM)

export const zoomOf = (image: Size, crop: Crop) => centerCrop(image, crop.width / crop.height).width / crop.width

/** Dời khung, dừng ở mép ảnh. */
export const moveCrop = (image: Size, crop: Crop, dx: number, dy: number): Crop => ({
  ...crop,
  x: clamp(crop.x + dx, 0, image.width - crop.width),
  y: clamp(crop.y + dy, 0, image.height - crop.height),
})

/** Phóng tới mức `zoom`; điểm `at` (0 tới 1, tính trong khung) đứng yên dưới ngón tay. */
export function zoomCrop(image: Size, crop: Crop, zoom: number, at: Point = { x: 0.5, y: 0.5 }): Crop {
  const ratio = crop.width / crop.height
  const width = centerCrop(image, ratio).width / clamp(zoom, 1, maxZoom(image, ratio))
  const height = width / ratio
  return moveCrop(image, { ...crop, width, height }, (crop.width - width) * at.x, (crop.height - height) * at.y)
}

/** Cỡ ảnh xuất ra: cạnh dài tối đa 1920, không bao giờ to hơn phần đã chọn. */
export function outputSize(crop: Size): Size {
  const scale = Math.min(1, MAX_SIDE / Math.max(crop.width, crop.height))
  return { width: Math.round(crop.width * scale), height: Math.round(crop.height * scale) }
}

/** Vẽ phần đã chọn ra tệp mới. Trình duyệt đã xoay ảnh theo hướng chụp khi mở, nên tệp mới đúng chiều sẵn. */
export async function cutImage(image: HTMLImageElement, crop: Crop, file: File): Promise<File> {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, outputSize(crop))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Không mở được canvas')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
  // PNG, WebP có thể có nền trong suốt nên không ép về JPEG. Trình duyệt không xuất được WebP thì tự trả PNG.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.92))
  if (!blob) throw new Error('Không xuất được ảnh')
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${blob.type.replace('image/', '').replace('jpeg', 'jpg')}`, { type: blob.type })
}
