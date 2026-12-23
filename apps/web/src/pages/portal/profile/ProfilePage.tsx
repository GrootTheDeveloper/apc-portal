import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { myTitle, usePresentThisYear } from '../../../layouts/myProfile'
import { safeHttpUrl } from '../../../lib/content'
import { PROFILE_EDIT } from '../../../lib/menu'
import { departmentLabel } from '../feed/text'
import { Block, ProjectRows, ROW, SkillPills } from '../members/MemberBits'
import { cohortLabel, phoneText } from '../members/types'
import { linkText, type ProfileData } from './types'

/** Hồ sơ của tôi (PAGE-MEM-11): đúng những gì cả CLB thấy, cộng số buổi năm nay và trạng thái trang trên web. */
export function ProfilePage() {
  const profile = useApi<ProfileData>('/portal/me/profile')
  return (
    <main>
      <AsyncState loading={profile.loading} skeleton="record" error={profile.error} empty={!profile.data} onRetry={profile.reload}>
        {profile.data && <Profile profile={profile.data} />}
      </AsyncState>
    </main>
  )
}

function Profile({ profile }: { profile: ProfileData }) {
  const { user } = useAuth()
  const title = myTitle(user, profile)
  const about = [
    title === 'Thành viên' ? (profile.department ? departmentLabel(profile.department.name) : 'Chưa vào ban') : title,
    cohortLabel(profile.cohort),
    profile.className && `lớp ${profile.className}`,
  ].filter(Boolean)
  const link = safeHttpUrl(profile.linkUrl)

  return (
    <>
      <section className="overflow-hidden rounded-[20px] shadow-[inset_0_0_0_1px_#D5DDE8] max-sm:-mx-4 max-sm:rounded-none max-sm:shadow-none">
        <div aria-hidden className="relative h-[190px] overflow-hidden bg-apc-blue max-sm:h-24">
          <span className="absolute -right-[30px] -top-[70px] h-[285px] w-[285px] rounded-full bg-apc-gold max-sm:-right-[30px] max-sm:top-[-70px] max-sm:h-36 max-sm:w-36" />
          <span className="absolute -bottom-[133px] right-[265px] h-[209px] w-[209px] rounded-full bg-apc-red max-sm:-bottom-[67px] max-sm:right-[124px] max-sm:h-[106px] max-sm:w-[106px]" />
        </div>
        <div className="relative flex flex-wrap items-end gap-x-[22px] px-[26px] pb-[22px] max-sm:px-4 max-sm:pb-0">
          <PersonAvatar
            key={profile.avatarUrl}
            name={profile.fullName}
            src={profile.avatarUrl}
            size={150}
            className="-mt-[62px] shadow-[0_0_0_6px_#fff] max-sm:-mt-11 max-sm:!h-[100px] max-sm:!w-[100px] max-sm:!text-[42px]"
          />
          <div className="min-w-0 flex-1 pb-1 max-sm:order-3 max-sm:mt-1.5 max-sm:basis-full">
            <h1 className="font-display text-[42px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] max-lg:text-[34px] max-sm:text-[29px]">{profile.fullName}</h1>
            <p className="text-[17px] text-muted max-sm:text-[16px]">{about.join(', ')}</p>
          </div>
          <Link to={PROFILE_EDIT} className={buttonClass('primary', 'max-sm:mb-1 max-sm:ml-auto sm:!min-h-[50px] sm:!rounded-xl sm:!px-5 sm:!text-[17px] sm:!shadow-[0_4px_0_#9A2A16]')}>
            <Icon name="edit" className="text-[21px]" />
            Sửa hồ sơ
          </Link>
        </div>
      </section>

      {/* Điện thoại xếp một cột: Liên hệ lên trước Dự án. */}
      <div className="mt-6 grid items-start gap-x-[34px] gap-y-6 max-sm:mt-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="contents lg:grid lg:gap-6">
          <Block title="Giới thiệu" className="min-w-0">
            {profile.tagline || profile.bio ? (
              <div className="grid gap-2 text-[18px] leading-normal [overflow-wrap:anywhere]">
                {profile.tagline && <p>{profile.tagline}</p>}
                {profile.bio && <p className="whitespace-pre-line text-[16.5px] text-muted">{profile.bio}</p>}
              </div>
            ) : (
              <p className="text-muted">Bạn chưa viết gì về mình. Bạn thêm một câu ở mục Sửa hồ sơ để mọi người dễ làm quen nhé.</p>
            )}
          </Block>
          <Block title="Kỹ năng" className="min-w-0">
            {profile.skills.length > 0 ? <SkillPills items={profile.skills} /> : <p className="text-muted">Bạn chưa chọn kỹ năng nào. Khi bạn chọn vài kỹ năng, mọi người trong CLB sẽ dễ tìm thấy bạn hơn.</p>}
          </Block>
          <Block title="Dự án" className="min-w-0 max-lg:order-2">
            {profile.projects.length > 0 ? <ProjectRows projects={profile.projects} linked={!user?.alumni} /> : <p className="text-muted">Khi bạn tham gia một dự án của CLB, dự án sẽ hiện ở đây.</p>}
          </Block>
        </div>
        <div className="contents lg:grid lg:gap-[18px]">
          <Block title="Liên hệ" className="min-w-0 max-lg:order-1">
            <ul className="grid gap-2">
              <ContactRow
                icon="chat"
                title={profile.phoneNumber ? `Zalo ${phoneText(profile.phoneNumber)}` : 'Bạn chưa thêm số Zalo'}
                note={!profile.phoneNumber ? 'Bạn thêm ở mục Sửa hồ sơ nhé' : user?.alumni ? 'Chỉ Ban Chủ nhiệm thấy, đổi ở mục Sửa hồ sơ' : profile.showZalo ? 'Cả CLB thấy, đổi ở mục Sửa hồ sơ' : 'Chỉ Ban Chủ nhiệm và trưởng ban của bạn thấy, đổi ở mục Sửa hồ sơ'}
              />
              {link && <ContactRow icon="link" title={linkText(link)} note="Trang riêng của bạn" href={link} />}
            </ul>
          </Block>
          <div className="grid min-w-0 gap-2 max-lg:order-3 max-lg:gap-5">
            <YearCount />
            <div className={`${ROW} !py-2`}>
              <Icon name="workspace_premium" className="text-[24px] text-apc-blue" />
              <p className="min-w-0 flex-1 font-bold">Thành tích của bạn</p>
              <RowLink to="/portal/profile/achievements">Xem và sửa</RowLink>
            </div>
            <div className={`${ROW} !py-2`}>
              <Icon name="public" className="text-[24px] text-apc-blue" />
              <p className="min-w-0 flex-1 font-bold">
                Trên web: <b className={profile.web.visible ? 'text-apc-blue' : 'text-muted'}>{profile.web.visible ? 'đang hiển thị' : 'chưa hiển thị'}</b>
              </p>
              {profile.web.shareCode && <RowLink to={`/people/${profile.web.shareCode}`}>Xem trang</RowLink>}
              <RowLink to="/portal/privacy">Thay đổi</RowLink>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

const RowLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="-my-1 inline-flex min-h-11 shrink-0 items-center px-1 font-extrabold text-apc-blue underline">
    {children}
  </Link>
)

function ContactRow({ icon, title, note, href }: { icon: string; title: string; note: string; href?: string }) {
  const content = (
    <>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <b className="block font-extrabold">{title}</b>
        <span className="text-[14.5px] text-muted">{note}</span>
      </span>
      <Icon name={icon} className="text-[24px] text-apc-blue" />
    </>
  )
  return (
    <li>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className={`${ROW} hover:bg-apc-blue-pale`}>
          {content}
        </a>
      ) : (
        <div className={ROW}>{content}</div>
      )}
    </li>
  )
}

/** Số buổi có mặt trong năm học; đang tải, lỗi hoặc là cựu thành viên thì vẫn còn đường sang Hành trình. */
function YearCount() {
  const present = usePresentThisYear()
  const alumni = useAuth().user?.alumni
  return (
    <div className={`${ROW} !py-2`}>
      <Icon name="route" className="text-[24px] text-apc-blue" />
      <p className="min-w-0 flex-1 font-bold">{present !== undefined && !alumni ? `${present} buổi năm nay` : 'Các buổi đã tham gia'}</p>
      <RowLink to="/portal/journey">Xem Hành trình</RowLink>
    </div>
  )
}
