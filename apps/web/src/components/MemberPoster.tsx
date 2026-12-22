import { useState } from 'react'

import { accentOf, idLine, MARK_PIECES, nameFontSize, posterName, schoolYear, SILHOUETTE } from './posterData'
import { uploadedImage } from '../lib/image'

type Props = {
  fullName: string
  department: string | null
  cohort?: string | null
  /** Chỉ truyền ở thẻ của chính mình. */
  studentId?: string | null
  avatarUrl?: string | null
  /** Bề rộng do nơi dùng quyết định (thẻ cao gấp 1,5 lần); mọi kích thước bên trong tính theo bề rộng này. */
  className?: string
}

// Số liệu thiết kế tính trên thẻ rộng 400px: 1px thiết kế = 0,25cqw.
const u = (px: number) => `${px / 4}cqw`
/** Cỡ chữ nhỏ không xuống dưới 11px, để thẻ thu nhỏ ở trang chủ vẫn đọc được. */
const small = (px: number) => `max(11px, ${u(px)})`
const MONO = 'font-code font-bold'

/** Thẻ poster đứng 2:3, dùng chung cho mặt trước thẻ thành viên và hàng "Gương mặt APC". */
export function MemberPoster({ fullName, department, cohort, studentId, avatarUrl, className = '' }: Props) {
  const [photoFailed, setPhotoFailed] = useState(false)
  const name = posterName(fullName)
  const id = idLine(studentId, cohort)
  const photoBox = { left: u(70), top: u(70), width: u(260), height: u(330) }

  return (
    <div style={{ containerType: 'inline-size' }} className={`relative aspect-[2/3] w-full ${className}`}>
      <article
        aria-label={`Thẻ thành viên ${fullName}`}
        style={{ borderRadius: u(24) }}
        className="absolute inset-0 overflow-hidden bg-apc-blue text-paper"
      >
        <div
          style={{ left: u(-70), top: u(60), width: u(240), height: u(240) }}
          className="absolute rounded-full bg-apc-blue-deep"
        />
        <div
          style={{ right: u(-60), top: u(250), width: u(190), height: u(190), background: accentOf(fullName) }}
          className="absolute rounded-full"
        />
        <p
          aria-hidden
          style={{ left: u(6), top: u(60), fontSize: u(132), writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          className="absolute m-0 font-display font-extrabold leading-[.85] tracking-[-0.03em] text-paper opacity-[.22]"
        >
          UMT
        </p>
        <p
          aria-hidden
          style={{ right: u(4), top: u(60), fontSize: u(132), writingMode: 'vertical-rl' }}
          className="absolute m-0 font-display font-extrabold leading-[.85] tracking-[-0.03em] text-paper opacity-[.22]"
        >
          APC
        </p>
        <div
          style={{ left: u(22), right: u(22), top: u(20), fontSize: small(12) }}
          className={`absolute flex items-center justify-between ${MONO}`}
        >
          <span>{'// apc · umt'}</span>
          <span>{schoolYear()}</span>
        </div>

        <div style={photoBox} className="absolute flex items-end justify-center overflow-hidden">
          {avatarUrl && !photoFailed ? (
            <img
              alt={`Ảnh chân dung ${fullName}`}
              {...uploadedImage(avatarUrl, '(min-width: 640px) 260px, 234px')}
              width={300}
              height={380}
              loading="lazy"
              style={{ borderRadius: `${u(28)} ${u(28)} 0 0` }}
              className="h-full w-full object-cover"
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <svg viewBox="0 0 260 330" role="img" aria-label="Ảnh chân dung chưa tải" className="block h-full w-full">
              {SILHOUETTE.map((p) => (
                <path key={p.d} d={p.d} fill={p.fill} stroke={'stroke' in p ? p.stroke : undefined} strokeWidth={'strokeWidth' in p ? p.strokeWidth : undefined} strokeLinejoin="round" />
              ))}
            </svg>
          )}
        </div>

        <div style={{ height: u(196) }} className="absolute inset-x-0 bottom-0 bg-ink" />
        <div style={{ left: u(22), right: u(90), bottom: u(22) }} className="absolute">
          <p
            style={{ fontSize: u(nameFontSize(name)), padding: `${u(8)} ${u(14)} ${u(4)}`, borderRadius: u(6) }}
            className="m-0 inline-block max-w-full whitespace-nowrap bg-apc-blue font-display font-extrabold leading-none"
          >
            {name}
          </p>
          {department && (
            <p style={{ marginTop: u(10), fontSize: small(14) }} className={`m-0 text-apc-gold-soft ${MONO}`}>
              {department}
            </p>
          )}
          {id && (
            <p style={{ marginTop: u(2), fontSize: small(14) }} className={`m-0 ${MONO}`}>
              {id}
            </p>
          )}
        </div>
        <div
          style={{ right: u(22), bottom: u(22), padding: u(8), borderRadius: u(14) }}
          className="absolute bg-paper"
        >
          <span aria-hidden style={{ width: u(42), height: u(52) }} className="relative block">
            {MARK_PIECES.map((src) => (
              <img key={src} alt="" src={src} className="absolute inset-0 h-full w-full" />
            ))}
          </span>
        </div>
      </article>
    </div>
  )
}
