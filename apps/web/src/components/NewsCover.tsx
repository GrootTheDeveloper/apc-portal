import { uploadedImage } from '../lib/image'

// Bìa thay thế khi bài chưa có ảnh: nền một màu logo và một linh vật, chọn theo slug nên mỗi bài luôn giữ một bìa.
const COVERS = [
  { field: 'bg-apc-blue', image: 'nang_thu', width: 293, height: 420 },
  { field: 'bg-ink', image: 'lua_sua', width: 306, height: 320 },
  { field: 'bg-apc-red', image: 'song_vay', width: 316, height: 420 },
] as const

type NewsCoverProps = { fileId: string | null; slug: string; className: string; sizes?: string; eager?: boolean }

/** Ảnh bìa của bài viết; `className` đặt chiều cao, `sizes` đổi khi ảnh to hơn trong thẻ thường. */
export function NewsCover({ fileId, slug, className, sizes = '(min-width: 768px) 480px, 200px', eager = false }: NewsCoverProps) {
  const loading = eager ? 'eager' : 'lazy'
  if (fileId) return <img alt="" loading={loading} width={480} height={270} {...uploadedImage(`/api/public/files/${fileId}`, sizes)} className={`w-full rounded-[20px] bg-soft object-cover object-[50%_40%] ${className}`} />
  const cover = COVERS[[...slug].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % COVERS.length]!
  return (
    <div className={`grid place-items-center overflow-hidden rounded-[20px] ${cover.field} ${className}`}>
      <img alt="" loading={loading} src={`/assets/mascot/${cover.image}.webp`} width={cover.width} height={cover.height} className="h-[92%] min-h-0 w-auto max-w-[94%] object-contain" />
    </div>
  )
}
