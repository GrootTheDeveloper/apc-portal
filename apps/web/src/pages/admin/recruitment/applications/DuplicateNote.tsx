import { useMemo } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import type { ApplicationDetail } from '../../../recruitment/types'
import type { Comparison, FoundPerson } from '../../members/contacts/contactText'

const WHO: Record<FoundPerson['kind'], string> = { ACCOUNT: 'một thành viên', APPLICANT: 'một đơn khác', ALUMNI: 'một cựu thành viên', GUEST: 'một khách', PARTNER: 'một đối tác' }

/** Nhắc Ban Chủ nhiệm khi người nộp đơn giống một hồ sơ đã có. Lỗi thì thôi, vì đây chỉ là lời gợi ý. */
export function DuplicateNote({ app }: { app: Pick<ApplicationDetail, 'id' | 'applicantName'> }) {
  const options = useMemo(() => ({ method: 'POST' as const, body: { except: app.id } }), [app.id])
  const { data } = useApi<{ items: (FoundPerson & { same: Comparison['same'] })[] }>('/admin/people/search', options)
  const [first, ...rest] = data?.items ?? []
  if (!first) return null
  const name = first.fullName.toLowerCase() === app.applicantName.toLowerCase() ? 'cùng tên' : `tên ${first.fullName}`
  const sign = first.same.phone ? ' dùng cùng số Zalo' : first.same.studentId ? ' có cùng MSSV' : rest.length > 0 ? '' : ' nhưng khác email'
  return (
    <div className="admin-note admin-note-gold !mb-3.5 flex items-center gap-2.5 !text-ink">
      <Icon name="join_inner" className="text-[22px] text-apc-gold-deep" />
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        Có thể trùng {rest.length + 1} người: có {WHO[first.kind]} {name}
        {sign}
        {rest.length > 0 && ` và ${rest.length} người nữa`}.
      </p>
      <Link to={`/admin/members/contacts/${encodeURIComponent(app.id)}/merge`} className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 font-extrabold text-apc-blue hover:underline">
        Xem<span className="sr-only"> hồ sơ có thể trùng</span>
      </Link>
    </div>
  )
}
