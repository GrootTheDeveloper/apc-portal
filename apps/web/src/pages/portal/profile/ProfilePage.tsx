import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FileUpload } from '../../../components/FileUpload'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { myTitle, usePresentThisYear } from '../../../layouts/myProfile'
import { api, ApiError } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { uploadedImage } from '../../../lib/image'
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
      <AsyncState loading={profile.loading} error={profile.error} empty={!profile.data} onRetry={profile.reload}>
        {profile.data && <Profile profile={profile.data} onReload={profile.reload} />}
      </AsyncState>
    </main>
  )
}

function Profile({ profile: loaded, onReload }: { profile: ProfileData; onReload: () => void }) {
  // Đổi ảnh bìa lưu ngay, nên lấy bản API vừa trả thay cho bản lúc mở trang để trang không phải tải lại.
  const [saved, setSaved] = useState<ProfileData | null>(null)
  const profile = saved && saved.updatedAt > loaded.updatedAt ? saved : loaded
  const { user } = useAuth()
  const title = myTitle(user, profile)
  const about = [
    title === 'Thành viên' ? (profile.department ? departmentLabel(profile.department.name) : 'Chưa vào ban') : title,
    cohortLabel(profile.cohort),
    profile.className && `lớp ${profile.className}`,
  ].filter(Boolean)
  const link = safeHttpUrl(profile.linkUrl)

  return (
    <div className="relative -mx-4 -mt-1.5 sm:contents">
      <section className="max-sm:contents sm:relative sm:overflow-hidden sm:rounded-[20px] sm:border sm:border-[#D5DDE8]">
        <Cover profile={profile} onSaved={setSaved} onStale={onReload} />
        <div className="relative flex flex-wrap items-end gap-x-[22px] px-[26px] pb-[22px] max-sm:z-10 max-sm:-mt-[24px] max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_92px] max-sm:items-start max-sm:gap-x-3 max-sm:rounded-t-[24px] max-sm:bg-paper max-sm:px-4 max-sm:pb-0">
          <PersonAvatar
            key={profile.avatarUrl}
            name={profile.fullName}
            src={profile.avatarUrl}
            size={150}
            className="-mt-[62px] max-sm:col-start-2 max-sm:row-start-1 max-sm:-mt-[46px] max-[366px]:!-mt-[24px] max-sm:!h-[92px] max-sm:!w-[92px] max-sm:border-[5px] max-sm:border-paper max-sm:!text-[38px] sm:shadow-[0_0_0_6px_#fff]"
          />
          <div className="min-w-0 flex-1 pb-1 max-sm:col-start-1 max-sm:row-start-1 max-sm:pt-4 max-sm:[overflow-wrap:anywhere]">
            <h1 className="font-display text-[42px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] max-lg:text-[34px] max-sm:text-[29px]">{profile.fullName}</h1>
            <p className="text-[17px] text-muted max-sm:text-[16px]">{about.join(', ')}</p>
          </div>
          <Link to={PROFILE_EDIT} className={buttonClass('primary', 'max-sm:col-span-2 max-sm:mt-2 max-sm:justify-self-start max-sm:!shadow-none sm:!min-h-[50px] sm:!rounded-xl sm:!px-5 sm:!text-[17px] sm:!shadow-[0_4px_0_#9A2A16]')}>
            <Icon name="edit" className="text-[21px]" />
            Sửa hồ sơ
          </Link>
        </div>
      </section>

      <div className="mt-6 grid items-start gap-x-[34px] gap-y-6 max-sm:relative max-sm:z-10 max-sm:mt-0 max-sm:bg-paper max-sm:px-4 max-sm:pt-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr] xl:grid-cols-3">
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
        </div>
        <Block title="Dự án" className="min-w-0">
          {profile.projects.length > 0 ? <ProjectRows projects={profile.projects} linked={!user?.alumni} /> : <p className="text-muted">Khi bạn tham gia một dự án của CLB, dự án sẽ hiện ở đây.</p>}
        </Block>
        <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:grid lg:gap-[18px] xl:col-start-3">
          <Block title="Liên hệ" className="min-w-0">
            <ul className="grid gap-2">
              <ContactRow
                icon="chat"
                title={profile.phoneNumber ? `Zalo ${phoneText(profile.phoneNumber)}` : 'Bạn chưa thêm số Zalo'}
                note={!profile.phoneNumber ? 'Bạn thêm ở mục Sửa hồ sơ nhé' : user?.alumni ? 'Chỉ Ban Chủ nhiệm thấy, đổi ở mục Sửa hồ sơ' : profile.showZalo ? 'Cả CLB thấy, đổi ở mục Sửa hồ sơ' : 'Chỉ Ban Chủ nhiệm và trưởng ban của bạn thấy, đổi ở mục Sửa hồ sơ'}
              />
              {link && <ContactRow icon="link" title={linkText(link)} note="Trang riêng của bạn" href={link} />}
            </ul>
          </Block>
          <div className="grid min-w-0 gap-2 max-lg:gap-5">
            <YearCount />
            <div className={`${ROW} !py-2`}>
              <Icon name="workspace_premium" className="text-[24px] text-apc-blue" />
              <p className="min-w-0 flex-1 font-bold">Thành tích của bạn</p>
              <RowLink to="/portal/profile/achievements">Xem và sửa</RowLink>
            </div>
            <div className={`${ROW} flex-wrap !py-2`}>
              <Icon name="public" className="text-[24px] text-apc-blue" />
              <p className="min-w-[120px] flex-1 font-bold">
                Trên web: <b className={profile.web.visible ? 'text-apc-blue' : 'text-muted'}>{profile.web.visible ? 'đang hiển thị' : 'chưa hiển thị'}</b>
              </p>
              {profile.web.shareCode && <RowLink to={`/people/${profile.web.shareCode}`}>Xem trang</RowLink>}
              <RowLink to="/portal/privacy">Thay đổi</RowLink>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Ảnh bìa dùng khung 3:1 trên điện thoại và 4:1 từ 640px. */
function Cover({ profile, onSaved, onStale }: { profile: ProfileData; onSaved: (profile: ProfileData) => void; onStale: () => void }) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [failedCover, setFailedCover] = useState<string | null>(null)
  const cover = profile.coverUrl === failedCover ? null : profile.coverUrl

  async function save(coverFileId: string | null) {
    setSaving(true)
    try {
      onSaved(await api<ProfileData>('/portal/me/profile', { method: 'PATCH', body: { coverFileId, updatedAt: profile.updatedAt } }))
      toast(coverFileId ? 'Đã đổi ảnh bìa' : 'Đã bỏ ảnh bìa')
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được ảnh bìa, bạn thử lại nhé.')
      if (caught instanceof ApiError && caught.status === 409) onStale()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="sticky top-[var(--portal-header)] z-0 bg-apc-blue sm:contents">
        {cover ? (
          <img {...uploadedImage(cover, '(min-width: 1024px) 1000px, 100vw')} alt="Ảnh bìa của bạn" onError={() => setFailedCover(cover)} className="block aspect-[4/1] w-full object-cover max-sm:aspect-[3/1]" />
        ) : (
          <div aria-hidden className="relative h-[190px] overflow-hidden bg-apc-blue max-sm:h-[148px]">
            <span className="absolute -right-[30px] -top-[70px] h-[285px] w-[285px] rounded-full bg-apc-gold max-sm:-right-[30px] max-sm:top-[-70px] max-sm:h-36 max-sm:w-36" />
            <span className="absolute -bottom-[133px] right-[265px] h-[209px] w-[209px] rounded-full bg-apc-red max-sm:-bottom-[67px] max-sm:right-[124px] max-sm:h-[106px] max-sm:w-[106px]" />
          </div>
        )}
      </div>
      {/* Các nút cuộn cùng nội dung: nằm trên thẻ (z-10) để thấy báo lỗi chọn ảnh, nhưng dưới thanh đầu trang (z-20) để không che chuông. */}
      <div className="absolute right-3 top-3 z-[15] flex max-w-[calc(100%-24px)] items-start justify-end gap-2 max-sm:right-[8px] max-sm:top-[8px] max-sm:max-w-[calc(100%-68px)] sm:[&_.btn]:!min-h-11 [&_.btn]:!bg-paper sm:[&_.btn]:!px-4 max-[366px]:[&_.btn]:!px-2 [&_.btn]:!text-[15px]">
        <FileUpload compact purpose="COVER" label={profile.coverUrl ? 'Đổi ảnh bìa' : 'Thêm ảnh bìa'} crop={COVER_CROP} disabled={saving} onUploaded={(id) => void save(id)} />
        {profile.coverUrl && (
          <Button type="button" variant="outline" disabled={saving} onClick={() => void save(null)}>
            Bỏ ảnh bìa
          </Button>
        )}
      </div>
    </>
  )
}

const COVER_CROP = { ratio: 4, phoneRatio: 3, card: { label: 'Trên trang hồ sơ' } }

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
