import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { buttonClass } from '../../components/buttonClass'
import { Eyebrow } from '../../components/Eyebrow'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { NotFound } from '../NotFound'

type PublicMember = {
  fullName: string
  department: string | null
  avatarUrl: string | null
  faculty: string | null
  cohort: string | null
  skills: string[]
  interestAreas: string[]
}

/** Hồ sơ công khai mở từ QR trên thẻ thành viên: chỉ hiện phần thành viên đã đồng ý. */
export function PublicMemberPage() {
  const { code } = useParams<{ code: string }>()
  // Mã gửi qua body POST; options phải ổn định giữa các lần render để useApi không gọi lại liên tục.
  const options = useMemo(() => ({ method: 'POST' as const, body: { code } }), [code])
  const { data: member, loading, error, reload } = useApi<PublicMember>(code ? '/public/members/by-code' : null, options)
  const [photoFailed, setPhotoFailed] = useState(false)

  if (!code || error?.status === 404) return <NotFound />

  const initial = member?.fullName.trim().charAt(0).toUpperCase() || '?'
  const details = [member?.faculty, member?.cohort].filter(Boolean).join(' · ')

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-[640px] flex-col items-center px-4 py-16 text-center">
      <Seo title="Hồ sơ thành viên" path={`/m/${code}`} robots="noindex, nofollow" />
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {member && (
          <>
            {member.avatarUrl && !photoFailed ? (
              <img
                alt=""
                className="h-40 w-40 rounded-full bg-soft object-cover"
                src={member.avatarUrl}
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <span
                aria-hidden
                className="flex h-40 w-40 items-center justify-center rounded-full bg-apc-blue font-display text-[64px] font-extrabold text-paper"
              >
                {initial}
              </span>
            )}
            <Eyebrow className="mt-8 text-apc-blue">thành viên APC</Eyebrow>
            <h1 className="mt-2 font-display text-[clamp(32px,6vw,48px)] font-extrabold leading-tight">{member.fullName}</h1>
            {member.department && <p className="mt-1 text-[18px] font-bold">{member.department}</p>}
            {details && <p className="mt-1 text-muted">{details}</p>}
            {member.skills.length > 0 && (
              <ul aria-label="Kỹ năng" className="mt-6 flex flex-wrap justify-center gap-2">
                {member.skills.map((skill) => (
                  <li key={skill} className="rounded-full bg-apc-blue-pale px-4 py-1.5 text-[15px] font-bold">
                    {skill}
                  </li>
                ))}
              </ul>
            )}
            <Link className={buttonClass('primary', 'mt-10')} to="/about">
              Tìm hiểu về APC
            </Link>
          </>
        )}
      </AsyncState>
    </main>
  )
}
