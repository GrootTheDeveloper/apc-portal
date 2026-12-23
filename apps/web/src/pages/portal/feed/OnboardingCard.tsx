import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { formatTime, vnParts } from '../../../lib/format'
import { downloadIcs } from '../../../lib/ics'
import { PROFILE_EDIT } from '../../../lib/menu'
import { dayLabel } from '../../../lib/when'
import { shortName } from './text'
import type { HomeData, OnboardingStep, SeatEvent } from './types'

const STEPS: Record<OnboardingStep, { icon: string; title: string; note: string }> = {
  group: { icon: 'forum', title: 'Vào nhóm Zalo của ban', note: 'Cả ban trao đổi ở nhóm này' },
  photo: { icon: 'add_a_photo', title: 'Thêm ảnh của bạn', note: 'Để cả nhà nhận ra bạn' },
  profile: { icon: 'badge', title: 'Thêm Zalo và kỹ năng', note: 'Để ban biết bạn giỏi gì' },
  calendar: { icon: 'calendar_add_on', title: 'Đưa lịch vào máy', note: 'Để không lỡ buổi nào' },
}

type Props = { onboarding: NonNullable<HomeData['onboarding']>; next: HomeData['next']; upcoming: SeatEvent[]; onChanged: () => void; className: string }

/** Lời chào và vài bước đầu cho bạn mới. API thôi trả khi đã đủ bước hoặc quá 30 ngày. */
export function OnboardingCard({ onboarding, next, upcoming, onChanged, className }: Props) {
  const { user } = useAuth()
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const { steps } = onboarding
  const first = upcoming[0]
  const people = [
    { person: onboarding.manager, label: 'Trưởng ban của bạn' },
    { person: onboarding.mentor, label: 'Người kèm bạn' },
  ].filter((entry) => entry.person !== null)

  async function save(body: { step: 'group' | 'calendar' } | { eventMedia: boolean } | { showOnWeb: boolean }) {
    setPending(true)
    setError('')
    try {
      await api('/portal/me/onboarding', { body })
      if ('eventMedia' in body) toast(body.eventMedia ? 'Cảm ơn bạn, tụi mình ghi lại rồi' : 'Tụi mình sẽ không đăng ảnh có bạn')
      if ('showOnWeb' in body) toast(body.showOnWeb ? 'Cảm ơn bạn, từ giờ khách xem web sẽ thấy bạn' : 'Tụi mình sẽ không hiện bạn trên web')
      onChanged()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  const row = 'flex min-h-[58px] w-full items-center gap-3 rounded-[14px] bg-paper py-1.5 pl-3 pr-2 text-left text-ink no-underline hover:text-ink'
  const choice = 'inline-flex min-h-11 shrink-0 items-center justify-center rounded-[9px] px-3.5 text-[15.5px] font-extrabold disabled:opacity-60'

  function renderStep({ key, done }: { key: OnboardingStep; done: boolean }) {
    const step = STEPS[key]
    const content = (
      <>
        <Icon name={done ? 'check_circle' : step.icon} className="text-[24px] text-apc-blue" />
        <span className="min-w-0 flex-1 leading-[1.3]">
          <b className="block font-extrabold">{step.title}</b>
          <span className="text-[14.5px] text-muted">{done ? 'Bạn làm xong rồi' : step.note}</span>
        </span>
      </>
    )
    if (key === 'group') {
      return (
        <div className={row}>
          {content}
          <a href={safeHttpUrl(onboarding.groupUrl)} target="_blank" rel="noreferrer" onClick={() => !done && void save({ step: 'group' })} className={`${choice} no-underline ${done ? 'text-apc-blue' : 'bg-apc-red text-paper hover:bg-apc-red-deep hover:text-paper'}`}>
            {done ? 'Mở nhóm' : 'Vào nhóm'}
          </a>
        </div>
      )
    }
    const chevron = <Icon name="chevron_right" className="text-[24px] text-muted" />
    if (key !== 'calendar') {
      return done ? (
        <div className={row}>{content}</div>
      ) : (
        <Link to={PROFILE_EDIT} className={row}>
          {content}
          {chevron}
        </Link>
      )
    }
    return (
      <button
        type="button"
        disabled={pending}
        className={row}
        onClick={() => {
          const events = next ? [next, ...upcoming] : upcoming
          if (events.length === 0) return toast('Chưa có buổi nào sắp tới, bạn quay lại sau nhé')
          if (!downloadIcs(events)) return
          toast('Đã tải lịch, bạn mở tệp vừa tải để thêm vào máy nhé')
          if (!done) void save({ step: 'calendar' })
        }}
      >
        {content}
        {chevron}
      </button>
    )
  }

  /** Câu hỏi đồng ý: thẻ hẹp thì cụm nút xuống hàng dưới. */
  function renderQuestion(title: string, note: ReactNode, answer: (yes: boolean) => void) {
    return (
      <div role="group" aria-label={title} className="mt-[7px] flex flex-wrap items-center justify-end gap-2.5 rounded-[14px] bg-apc-gold-pale py-2.5 pl-3.5 pr-2.5 text-ink">
        <span className="min-w-0 flex-1 basis-[190px] leading-[1.3]">
          <b className="block font-extrabold">{title}</b>
          <span className="text-[14.5px] text-[#6B4700]">{note}</span>
        </span>
        <span className="flex gap-2.5">
          <button type="button" disabled={pending} onClick={() => answer(true)} className={`${choice} bg-apc-blue text-paper hover:bg-apc-blue-deep`}>
            Đồng ý
          </button>
          <button type="button" disabled={pending} onClick={() => answer(false)} className={`${choice} bg-paper text-ink shadow-[inset_0_0_0_1.5px_#9FB0C6]`}>
            Không
          </button>
        </span>
      </div>
    )
  }

  return (
    <section aria-label="Bắt đầu cùng APC" className={`${className} grid gap-3`}>
      <h2 className="font-display text-[33px] font-extrabold leading-[1.05] [text-wrap:balance]">Chào {user?.fullName.trim().split(/\s+/).at(-1)}, mừng bạn đến với APC Portal!</h2>
      <div className="rounded-[22px] bg-apc-blue px-3 pb-3 pt-3.5 text-paper">
        <div className="flex items-center justify-between px-1 pb-2.5">
          <h3 className="font-display text-[24px] font-bold leading-[1.12]">Vài bước bắt đầu</h3>
          <span className="inline-flex shrink-0 items-center gap-1.5 font-extrabold">
            <Icon name="push_pin" className="text-[19px] text-apc-gold-soft" />
            {steps.filter((step) => step.done).length} trên {steps.length}
          </span>
        </div>
        <ul className="grid gap-[7px]">
          {steps.map((step) => (
            <li key={step.key}>{renderStep(step)}</li>
          ))}
        </ul>
        {!onboarding.mediaAnswered && renderQuestion('Bạn đồng ý cho CLB đăng ảnh có bạn?', 'Chưa trả lời sẽ không đăng', (yes) => save({ eventMedia: yes }))}
        {!onboarding.webAnswered &&
          renderQuestion(
            'Bạn muốn hiện trên web CLB không?',
            <>
              Khách xem web sẽ thấy tên, ảnh, ban và chức vụ của bạn. Chưa trả lời sẽ không hiện, đổi lại ở{' '}
              <Link to="/portal/privacy" className="font-extrabold text-apc-blue underline">
                Quyền riêng tư
              </Link>
              .
            </>,
            (yes) => save({ showOnWeb: yes }),
          )}
        {error && (
          <p role="alert" className="mt-[7px] rounded-[14px] bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            {error}
          </p>
        )}
      </div>
      {people.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {people.map(({ person, label }) => (
            <Link key={label} to={`/portal/members/${person!.id}`} className="grid justify-items-center rounded-2xl bg-soft p-3 text-center leading-[1.35] text-ink no-underline hover:bg-apc-blue-pale hover:text-ink">
              <PersonAvatar name={person!.name} src={person!.avatarUrl} size={56} className="mb-1.5" />
              <b className="font-extrabold">{shortName(person!.name)}</b>
              <span className="text-[14.5px] text-muted">{label}</span>
            </Link>
          ))}
        </div>
      )}
      {first && (
        <Link to={`/portal/events/${first.id}`} className="flex items-center gap-3 rounded-[18px] bg-apc-gold-pale px-3.5 py-3 text-ink no-underline hover:text-ink">
          <span className="w-[54px] shrink-0 rounded-xl bg-apc-gold py-1.5 text-center">
            <b className="block font-display text-[26px] font-extrabold leading-none">{String(vnParts(first.startAt).day).padStart(2, '0')}</b>
            <span className="text-[14px] font-extrabold">Th{vnParts(first.startAt).month}</span>
          </span>
          <span className="min-w-0 flex-1 leading-[1.35]">
            <span className="block text-[14.5px] font-bold">
              {onboarding.attended ? 'Buổi tiếp theo của bạn' : 'Buổi đầu tiên của bạn'} vào {dayLabel(first.startAt)}
            </span>
            <b className="block text-[17px] font-extrabold [overflow-wrap:anywhere]">{first.title}</b>
            {[formatTime(first.startAt), first.location].filter(Boolean).join(', ')}
          </span>
          <Icon name="chevron_right" />
        </Link>
      )}
    </section>
  )
}
