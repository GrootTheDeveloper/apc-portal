import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { safeHttpUrl } from '../../../../lib/content'
import { uploadedImage } from '../../../../lib/image'
import { zaloLink } from '../../../../lib/zalo'
import { NotFound } from '../../../NotFound'
import { Block, ProjectRows, SkillPills, TAG_BLUE } from '../MemberBits'
import { cohortLabel, type DirectoryProfile, memberTitle, peopleText, phoneText, safeAvatarSrc } from '../types'

/**
 * Hồ sơ một bạn trong danh bạ (PAGE-MEM-10, MEM-10). Không có MSSV, email, buổi đã tham gia; số Zalo chỉ có khi chính chủ
 * bật chia sẻ.
 */
export function MemberDirectoryDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const { state } = useLocation() as { state: { search?: string } | null }
  const { data: member, loading, error, reload } = useApi<DirectoryProfile>(`/portal/members/${encodeURIComponent(id)}`)

  if (error?.status === 404) return <NotFound compact home="/portal/members" />

  return (
    <main>
      {/* Về lại danh bạ đúng bộ lọc lúc nãy. */}
      <Link to={`/portal/members${state?.search ? `?${state.search}` : ''}`} className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
        <Icon name="arrow_back" className="text-[21px]" />
        Cả CLB
      </Link>
      <AsyncState loading={loading} skeleton="record" error={error} empty={!member} onRetry={reload}>
        {member && <Profile member={member} />}
      </AsyncState>
    </main>
  )
}

function Profile({ member }: { member: DirectoryProfile }) {
  const zalo = zaloLink(member.zaloPhone)
  const cohort = cohortLabel(member.cohort)
  const jobUrl = safeHttpUrl(member.jobDescriptionUrl)
  const { teammates } = member
  return (
    <div className="flex items-start gap-[30px] max-lg:flex-col max-lg:gap-5">
      <Seo title={member.fullName} description="Hồ sơ danh bạ thành viên CLB APC." path={`/portal/members/${member.id}`} robots="noindex, nofollow" />
      <aside className="w-full shrink-0 overflow-hidden rounded-[20px] lg:w-[340px]">
        <Photo key={member.id} name={member.fullName} src={member.avatarUrl} />
        <div className="bg-ink px-5 pb-5 pt-4 text-paper max-sm:px-4 max-sm:pt-3.5">
          <h1 className="font-display text-[34px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] max-sm:text-[28px]">{member.fullName}</h1>
          <p className="text-[17px] font-extrabold text-apc-gold-soft">
            {memberTitle(member)}
            <span className="sm:hidden">{[cohort, member.className && `lớp ${member.className}`].filter(Boolean).map((item) => `, ${item}`)}</span>
          </p>
          {jobUrl && (
            <a href={jobUrl} target="_blank" rel="noreferrer" className="tap inline-flex min-h-8 items-center font-extrabold underline">
              Mô tả công việc
            </a>
          )}
          {(cohort || member.className) && (
            <p className="mt-2 flex flex-wrap gap-[7px] max-sm:hidden">
              {cohort && <span className={TAG_BLUE}>{cohort}</span>}
              {member.className && <span className={TAG_BLUE}>Lớp {member.className}</span>}
            </p>
          )}
          {zalo ? (
            <>
              <a
                href={zalo}
                target="_blank"
                rel="noreferrer"
                className={buttonClass('primary', 'mt-4 w-full !min-h-[50px] !rounded-xl !bg-apc-gold !text-[17px] !text-ink !shadow-[0_4px_0_#B87A00] hover:!bg-apc-gold-soft focus-visible:!outline-apc-gold-soft')}
              >
                <Icon name="chat" className="text-[21px]" />
                Nhắn Zalo
                <span className="sr-only"> (mở tab mới)</span>
              </a>
              <p className="mt-2.5 flex items-center gap-2 text-[15px] text-apc-blue-pale">
                <Icon name="call" className="text-[19px] max-sm:hidden" />
                <span>
                  <span className="sm:hidden">Zalo </span>
                  {phoneText(member.zaloPhone ?? '')}, bạn ấy chia sẻ với cả CLB
                </span>
              </p>
            </>
          ) : (
            <p className="mt-3.5 flex items-center gap-2 text-[15px] text-apc-blue-pale">
              <Icon name="chat" className="text-[19px]" />
              Bạn ấy chưa chia sẻ Zalo
            </p>
          )}
        </div>
      </aside>

      <div className="grid w-full min-w-0 flex-1 gap-6">
        {member.coverUrl && <img {...uploadedImage(member.coverUrl, '(min-width: 1024px) 700px, 100vw')} alt={`Ảnh bìa của ${member.fullName}`} className="block aspect-[4/1] w-full rounded-[20px] object-cover" />}
        {member.tagline && (
          <div className="flex items-center gap-3 rounded-[14px] bg-apc-gold-pale px-4 py-3.5">
            <Icon name="format_quote" className="text-[28px] text-[#8A5B00]" />
            <p className="min-w-0 text-[17.5px] font-bold leading-[1.35] [overflow-wrap:anywhere]">{member.tagline}</p>
          </div>
        )}
        <Block title="Kỹ năng">
          {member.skills.length > 0 ? <SkillPills items={member.skills} /> : <p className="text-muted">Bạn ấy chưa chọn kỹ năng nào.</p>}
        </Block>
        {member.projects.length > 0 && (
          <Block title="Dự án">
            <ProjectRows projects={member.projects} />
          </Block>
        )}
        {teammates.items.length > 0 && (
          <Block title="Bạn cùng ban">
            <div className="flex items-center gap-3">
              <ul className="flex">
                {teammates.items.slice(0, teammates.total > 3 ? 2 : 3).map((mate, index) => (
                  <li key={mate.id} className={index > 0 ? '-ml-2.5' : ''}>
                    <Link to={`/portal/members/${mate.id}`} aria-label={mate.fullName} title={mate.fullName} className="block rounded-full shadow-[0_0_0_2px_#fff] focus-visible:relative">
                      <PersonAvatar name={mate.fullName} src={mate.avatarUrl} size={44} />
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="min-w-0">{peopleText(teammates.items.map((mate) => mate.fullName), teammates.total)}</p>
            </div>
          </Block>
        )}
      </div>
    </div>
  )
}

/** Ảnh lớn đầu thẻ; chưa có ảnh hoặc ảnh hỏng thì hiện chữ cái đầu trên nền nhạt. */
function Photo({ name, src }: { name: string; src: string | null }) {
  const [broken, setBroken] = useState(false)
  const url = broken ? null : safeAvatarSrc(src)
  if (url) return <img {...uploadedImage(url, '(min-width: 1024px) 480px, 100vw')} alt={`Ảnh ${name}`} width={480} height={320} onError={() => setBroken(true)} className="block h-[320px] w-full object-cover object-[50%_20%] max-lg:h-[250px]" />
  return (
    <div className="grid h-[200px] place-items-center bg-soft">
      <PersonAvatar name={name} size={132} />
    </div>
  )
}
