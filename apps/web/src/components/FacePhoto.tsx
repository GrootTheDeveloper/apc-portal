import { useState } from 'react'

import { uploadedImage } from '../lib/image'
import { mascotOf } from '../lib/mascots'

type FacePhotoProps = {
  src: string | null
  /** bề rộng ảnh chiếm trên màn, vd "240px" */
  sizes: string
  /** thứ tự trong hàng, để linh vật cạnh nhau không trùng; trang của một người thì truyền tên */
  seed: number | string
  /** trống khi tên đã nằm ngay cạnh ảnh */
  alt?: string
  eager?: boolean
}

/** Ảnh chân dung phủ kín khung. Người chưa có ảnh, hoặc chưa đồng ý hiện ảnh, thì một linh vật đứng thay. */
export function FacePhoto({ src, sizes, seed, alt = '', eager = false }: FacePhotoProps) {
  const [failed, setFailed] = useState(false)
  const loading = eager ? undefined : 'lazy'
  if (src && !failed) {
    return (
      <img
        {...uploadedImage(src, sizes)}
        alt={alt}
        loading={loading}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-[50%_20%] transition-[scale] duration-500 group-hover:scale-105"
      />
    )
  }
  const mascot = mascotOf(seed)
  return (
    <span className="flex h-full w-full items-end justify-center overflow-hidden pt-[6%]">
      <img
        alt={alt && 'Linh vật đứng thay ảnh'}
        loading={loading}
        src={`/assets/mascot/${mascot.file}.webp`}
        width={mascot.width}
        height={mascot.height}
        className="h-full w-auto max-w-[94%] origin-bottom object-contain object-bottom transition-[scale] duration-500 group-hover:scale-105"
      />
    </span>
  )
}
