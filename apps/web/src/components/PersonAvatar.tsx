import { useState } from 'react'

import { uploadedImage } from '../lib/image'
import { safeAvatarSrc } from '../pages/portal/members/types'

const TONES = ['bg-[#DCE9FA] text-[#0B4A94]', 'bg-apc-gold-pale text-[#6B4700]', 'bg-apc-red-pale text-apc-red-deep']

/** Chữ cái đầu của tên gọi (từ cuối): "Nguyễn Minh Anh" → "A". */
const initialOf = (name: string) => name.trim().split(/\s+/).at(-1)?.charAt(0).toUpperCase() || '?'

/**
 * Ảnh tròn của một người trong portal. Chưa có ảnh (hoặc ảnh lỗi) thì hiện chữ cái đầu trên một trong ba màu nhạt của
 * APC, chọn theo chữ cái nên một người luôn cùng màu ở mọi trang.
 */
export function PersonAvatar({ name, src, size = 44, className = '' }: { name: string; src?: string | null; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false)
  const url = broken ? null : safeAvatarSrc(src ?? null)
  const initial = initialOf(name)
  if (url) return <img {...uploadedImage(url, `${size}px`)} alt="" loading="lazy" width={size} height={size} onError={() => setBroken(true)} className={`shrink-0 rounded-full bg-soft object-cover ${className}`} style={{ width: size, height: size }} />
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-display font-bold ${TONES[initial.charCodeAt(0) % TONES.length]} ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  )
}
