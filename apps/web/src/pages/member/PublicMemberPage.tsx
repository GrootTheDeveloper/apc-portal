import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { buttonClass } from '../../components/buttonClass'
import { MARK_PIECES, posterName, SILHOUETTE } from '../../components/posterData'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { NotFound } from '../NotFound'
import { uploadedImage } from '../../lib/image'

type PublicMember = {
  fullName: string
  department: string | null
  avatarUrl: string | null
  faculty: string | null
  cohort: string | null
  skills: string[]
  interestAreas: string[]
}

/** Hồ sơ công khai mở từ QR trên thẻ thành viên: chỉ hiện phần thành viên đã đồng ý. Khối rộng 390px, canh giữa trên máy tính. */
export function PublicMemberPage() {
  const { code } = useParams<{ code: string }>()
  // Mã gửi qua body POST; options phải ổn định giữa các lần render để useApi không gọi lại liên tục.
  const options = useMemo(() => ({ method: 'POST' as const, body: { code } }), [code])
  const { data: member, loading, error, reload } = useApi<PublicMember>(code ? '/public/members/by-code' : null, options)
  const [photoFailed, setPhotoFailed] = useState(false)

  if (!code || error?.status === 404) return <NotFound />

  const faculty = member?.faculty && (/^khoa\s/i.test(member.faculty) ? member.faculty : `Khoa ${member.faculty}`)
  const details = [faculty, member?.cohort].filter(Boolean).join(' · ')

  return (
    <main className="mx-auto min-h-[70vh] max-w-[420px] px-4 pb-10 pt-6">
      <Seo title="Hồ sơ thành viên" path={`/m/${code}`} robots="noindex, nofollow" />
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {member && (
          <>
            <div className="mb-3 flex items-center justify-between">
              <span aria-hidden className="relative block h-8 w-[26px] flex-none">
                {MARK_PIECES.map((src) => (
                  <img key={src} alt="" src={src} className="absolute inset-0 h-full w-full" />
                ))}
              </span>
              <Link to="/" className="font-code text-[13px] font-bold text-apc-blue no-underline">
                apc.edu.vn
              </Link>
            </div>
            <section className="relative overflow-hidden rounded-[20px] bg-apc-blue px-5 pt-5 text-center text-paper">
              <div className="absolute -right-[50px] top-10 h-[150px] w-[150px] rounded-full bg-apc-gold" />
              <div className="absolute -left-[60px] top-2.5 h-[150px] w-[150px] rounded-full bg-apc-blue-deep" />
              <div className="relative flex h-[190px] items-end justify-center overflow-hidden">
                {member.avatarUrl && !photoFailed ? (
                  <img
                    alt={`Ảnh chân dung ${member.fullName}`}
                    {...uploadedImage(member.avatarUrl, '150px')}
                    width={150}
                    height={190}
                    className="h-full w-[150px] rounded-t-[20px] object-cover"
                    onError={() => setPhotoFailed(true)}
                  />
                ) : (
                  <svg viewBox="0 0 260 330" width="150" height="190" role="img" aria-label="Ảnh chân dung chưa có" className="block">
                    {SILHOUETTE.map((p) => (
                      <path key={p.d} d={p.d} fill={p.fill} stroke={'stroke' in p ? p.stroke : undefined} strokeWidth={'strokeWidth' in p ? p.strokeWidth : undefined} strokeLinejoin="round" />
                    ))}
                  </svg>
                )}
              </div>
            </section>
            <div className="-mt-px rounded-b-[20px] bg-ink px-5 py-[18px] text-paper">
              <h1 className="font-display text-[34px] font-extrabold uppercase leading-none">{posterName(member.fullName)}</h1>
              <p className="mt-1.5 font-code text-[13px] font-bold text-apc-gold-soft">
                {member.department ? `${member.department} · ` : ''}Thành viên APC
              </p>
            </div>
            <section className="mt-4">
              <p className="font-code text-[15px] font-bold text-apc-blue">{'// giới thiệu'}</p>
              {member.skills.length > 0 && (
                <ul aria-label="Kỹ năng" className="mt-2 flex flex-wrap gap-1.5">
                  {member.skills.map((skill) => (
                    <li key={skill} className="whitespace-nowrap rounded-md bg-ink px-[9px] py-[3px] font-code text-[13px] font-bold text-paper">
                      {skill}
                    </li>
                  ))}
                </ul>
              )}
              {details && <p className="mt-3 text-[16px] text-muted">{details}</p>}
              {member.skills.length === 0 && !details && <p className="mt-2 text-[16px] text-muted">Thành viên chưa chia sẻ thêm thông tin.</p>}
            </section>
            <section className="mt-4 rounded-[20px] bg-soft p-4">
              <p className="font-code text-[15px] font-bold text-apc-blue">{'// apc là gì?'}</p>
              <p className="mt-1.5 font-extrabold">Câu lạc bộ công nghệ của UMT: học, làm dự án và tổ chức sự kiện cùng nhau.</p>
              <p className="mt-3">
                <Link className={buttonClass('primary', 'w-full')} to="/about">
                  Tìm hiểu về APC
                </Link>
              </p>
            </section>
            <p className="mt-3 text-center text-[13px] text-muted">Thành viên đã đồng ý hiển thị thông tin này.</p>
          </>
        )}
      </AsyncState>
    </main>
  )
}
