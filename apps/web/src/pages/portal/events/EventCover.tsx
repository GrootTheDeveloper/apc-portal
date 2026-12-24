import { useState } from 'react'

import { eventIcon } from '../../../lib/eventVisual'
import { uploadedImage } from '../../../lib/image'
import { eventLook } from './eventLook'

/** Ảnh bìa; chưa có thì mảng màu với linh vật theo loại sự kiện. `compact`: khung thấp trên điện thoại chỉ vẽ một món đồ. */
export function EventCover({ event, compact = false, lazy = false, sizes, className = '' }: { event: { eventType: string; coverImageUrl: string | null }; compact?: boolean; /** ảnh trong danh sách dài */ lazy?: boolean; sizes?: string; className?: string }) {
  const [broken, setBroken] = useState(false)
  if (event.coverImageUrl && !broken) return <img loading={lazy ? 'lazy' : undefined} {...uploadedImage(event.coverImageUrl, sizes ?? (compact ? '(min-width: 1024px) 810px, 100vw' : '370px'))} alt="" onError={() => setBroken(true)} className={`block w-full bg-soft object-cover ${className}`} />
  const look = eventLook(event.eventType)
  return (
    <div className={`flex items-center justify-center overflow-hidden ${look.cover} ${className}`}>
      <img src={`/assets/mascot/${look.mascot}.webp`} alt="" className={`h-[92%] max-w-[94%] object-contain ${compact ? 'max-sm:hidden' : ''}`} />
      {compact && <img src={eventIcon(event.eventType).src} alt="" className="h-[72%] object-contain sm:hidden" />}
    </div>
  )
}
