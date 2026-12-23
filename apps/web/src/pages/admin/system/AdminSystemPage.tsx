import { type FormEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { useLogout } from '../../../layouts/useLogout'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatTime, toVnDatetimeInput } from '../../../lib/format'
import { dayLabel } from '../../../lib/when'
import { givenName, type RoleHolder, type RoleHolders, shortName } from '../accounts/accountTypes'
import { type Card, type JobRow, jobRows, problemCount, systemCards, type SystemStatus } from './status'

const BADGE_TONE: Record<Card['level'], string> = { ok: '!bg-[#dcf2e3] !text-[#14532d]', warn: 'admin-badge-gold', bad: '!bg-apc-red !text-white', off: '' }
const contactText = (name: string) => `Chào ${givenName(name)}, APC Portal đang có việc cần bạn xem giúp tụi mình nhé.`

/** PAGE-OPS-01: hệ thống đang ra sao, hỏng thì làm gì. Ban Chủ nhiệm xem, người giữ quyền kỹ thuật ghi lần thử khôi phục. */
export function AdminSystemPage() {
  const { user } = useAuth()
  const { logout } = useLogout()
  const tech = hasRole(user, 'TECH_ADMIN')
  const status = useApi<SystemStatus>('/admin/system/status')
  const roles = useApi<RoleHolders>('/admin/access-control/roles')
  const [dialog, setDialog] = useState<'revoke' | 'drill' | null>(null)

  const data = status.data
  const now = data ? new Date(data.measuredAt) : new Date()
  const cards = data ? systemCards(data, now) : []
  const jobs = data ? jobRows(data, now) : []
  const problems = problemCount(cards, jobs)
  const serious = cards.some((card) => card.level === 'bad') || jobs.some((job) => job.state === 'bad')
  const keepers = (roles.data?.holders ?? []).filter((holder) => holder.role === 'TECH_ADMIN' && holder.status === 'ACTIVE' && holder.userId !== user?.id)

  return (
    <main>
      <Seo title="Hệ thống" description="Tình trạng máy chủ, sao lưu và các dịch vụ của APC Portal." path="/admin/system" robots="noindex, nofollow" />
      <h1 className="sr-only">Hệ thống</h1>

      <AsyncState loading={status.loading} skeleton="cards" error={status.error} empty={!data} emptyText="Tụi mình chưa đo được tình trạng máy chủ" onRetry={status.reload}>
        {data && (
          <>
            <section className={`flex flex-wrap items-center gap-4 rounded-[14px] px-5 py-4 text-white sm:gap-6 ${serious ? 'bg-apc-red-deep' : 'bg-apc-blue'}`}>
              <img src={`/assets/mascot/${serious ? 'lua_sua' : problems > 0 ? 'lua_viec' : 'nang_ngu'}.webp`} alt="" className="h-24 w-24 shrink-0 object-contain max-sm:h-16 max-sm:w-16" />
              <div className="min-w-[190px] flex-1" role="status">
                <p className="font-code text-[13px] font-bold text-apc-gold-pale">// đo lúc {formatTime(data.measuredAt)}, {dayLabel(data.measuredAt)}</p>
                <h2 className="font-display text-[34px] font-extrabold leading-tight max-sm:text-[26px]">
                  {problems === 0 ? 'Hệ thống đang ổn định' : `Có ${problems} việc cần xem`}
                </h2>
                <p>{problems === 0 ? 'Hiện tại chưa có việc gì cần xử lý.' : 'Bạn xem các ô được đánh dấu bên dưới nhé.'}</p>
              </div>
              <Button type="button" variant="light" disabled={status.refreshing} onClick={status.reload}>
                <Icon name="refresh" className="text-[20px]" />
                {status.refreshing ? 'Đang đo…' : 'Kiểm tra lại'}
              </Button>
            </section>

            <ul className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((card) => (
                <StatusCard key={card.key} card={card} contact={card.level === 'bad' ? keepers.find((holder) => holder.phoneNumber) : undefined}>
                  {card.key === 'drill' && tech && (
                    <Button type="button" variant="outline" onClick={() => setDialog('drill')}>
                      <Icon name="task_alt" className="text-[20px]" />
                      Ghi nhận đã thử
                    </Button>
                  )}
                  {card.key === 'email' && card.level !== 'ok' && (
                    <Link to="/admin/email-deliveries" className={buttonClass('outline')}>Xem Email đã gửi</Link>
                  )}
                </StatusCard>
              ))}
            </ul>

            <div className="mt-3.5 grid items-start gap-3.5 lg:grid-cols-2">
              <Jobs jobs={jobs} />
              <Incident keepers={keepers} online={data.onlineUsers} onRevoke={() => setDialog('revoke')} />
            </div>
          </>
        )}
      </AsyncState>

      <ConfirmDialog
        open={dialog === 'revoke'}
        danger
        reason="none"
        title="Đăng xuất cả CLB?"
        description={`${data?.onlineUsers ?? 0} bạn đang đăng nhập, kể cả bạn, sẽ bị đăng xuất khỏi mọi thiết bị và cần đăng nhập lại.`}
        confirmLabel={`Đăng xuất ${data?.onlineUsers ?? 0} bạn`}
        confirmIcon="logout"
        onConfirm={async () => {
          await api('/admin/accounts/revoke-all-sessions', { method: 'POST' })
          // Phiên của chính mình vừa bị thu hồi: về trang chủ như bấm Đăng xuất.
          logout()
        }}
        onClose={() => setDialog(null)}
      />
      {dialog === 'drill' && <DrillDialog onClose={() => setDialog(null)} onSaved={status.reload} />}
    </main>
  )
}

function StatusCard({ card, contact, children }: { card: Card; contact?: RoleHolder | undefined; children?: ReactNode }) {
  const bad = card.level === 'bad'
  return (
    <li aria-label={card.title} className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[14px] border p-4 ${bad ? 'border-2 border-apc-red bg-[#fdf1ee]' : 'border-[#d5dde8] bg-paper'}`}>
      <div className="flex w-full items-center gap-3">
        <span aria-hidden className={`grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[10px] ${bad ? 'bg-apc-red text-white' : 'bg-apc-blue-pale text-apc-blue'}`}>
          <Icon name={card.icon} className="text-[22px]" />
        </span>
        <h2 className="min-w-0 flex-1 text-[16px] font-bold">{card.title}</h2>
        <span className={`admin-badge ${BADGE_TONE[card.level]}`}>{card.badge}</span>
      </div>
      <p className={`max-w-full font-display text-[24px] font-bold leading-tight [overflow-wrap:anywhere] ${bad ? 'text-apc-red-deep' : ''} ${card.key === 'email' ? '!text-[19px]' : ''}`}>{card.value}</p>
      {card.percent !== undefined && (
        <div role="progressbar" aria-label="Ổ đĩa đã dùng" aria-valuenow={card.percent} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-[#dbe3ee]">
          <div className={`h-full ${bad ? 'bg-apc-red' : 'bg-apc-blue'}`} style={{ width: `${card.percent}%` }} />
        </div>
      )}
      {card.note && <p className="text-[15px] text-muted">{card.note}</p>}
      {card.todo && <p className="text-[15px] font-bold">Việc cần làm: {card.todo}</p>}
      {children}
      {contact && <ZaloButton phone={contact.phoneNumber} text={contactText(contact.fullName)} />}
    </li>
  )
}

const JOB_MARK = {
  ok: { icon: 'check_circle', tone: 'text-[#1e8a4c]', label: 'Chạy tốt' },
  bad: { icon: 'error', tone: 'text-apc-red', label: 'Cần xem' },
  waiting: { icon: 'schedule', tone: 'text-muted', label: 'Chưa chạy' },
} as const

function Jobs({ jobs }: { jobs: JobRow[] }) {
  return (
    <section aria-label="Hệ thống tự chạy" className="rounded-[14px] border border-[#d5dde8] bg-paper p-4">
      <h2 className="border-b border-[#d5dde8] pb-2.5 font-display text-[21px] font-bold">Hệ thống tự chạy</h2>
      {jobs.length === 0 && <p className="pt-3 text-muted">Máy chủ này chưa hẹn việc tự chạy nào.</p>}
      <ul>
        {jobs.map((job) => (
          <li key={job.name} className="flex items-center gap-3 border-b border-[#d5dde8] py-2.5 last:border-b-0">
            <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-soft text-apc-blue">
              <Icon name={job.icon} className="text-[22px]" />
            </span>
            <div className="min-w-0 flex-1 leading-snug">
              <p className="font-bold">{job.label}</p>
              <p className={`text-[15px] ${job.state === 'bad' ? 'font-bold text-apc-red-deep' : 'text-muted'}`}>{job.note}</p>
            </div>
            {job.time && <span className="text-[15px] font-bold text-muted">{job.time}</span>}
            <span className={JOB_MARK[job.state].tone}>
              <Icon name={JOB_MARK[job.state].icon} className="text-[24px]" />
              <span className="sr-only">{JOB_MARK[job.state].label}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Step({ number, title, note, children }: { number: number; title: string; note: string; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-white/20 py-2.5">
      <span aria-hidden className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-apc-gold font-display font-extrabold text-ink">{number}</span>
      <div className="min-w-[180px] flex-1 leading-snug">
        <p className="font-extrabold">{title}</p>
        <p className="text-[15px] text-white/80">{note}</p>
      </div>
      {children}
    </li>
  )
}

function Incident({ keepers, online, onRevoke }: { keepers: RoleHolder[]; online: number; onRevoke: () => void }) {
  const [first, ...others] = keepers.map((holder) => shortName(holder.fullName))
  const reachable = keepers.find((holder) => holder.phoneNumber)
  return (
    <section aria-label="Khi có sự cố" className="rounded-[14px] bg-ink p-5 text-white">
      <h2 className="font-display text-[21px] font-bold">Khi có sự cố</h2>
      <p className="mb-3">Bạn cứ làm lần lượt từng bước dưới đây.</p>
      <ol>
        <Step number={1} title="Khóa tài khoản đáng ngờ" note="Bạn ấy bị đăng xuất ngay">
          <Link to="/admin/accounts" className={buttonClass('danger', '!bg-paper')}>
            <Icon name="lock" className="text-[20px]" />
            Chọn tài khoản
          </Link>
        </Step>
        <Step number={2} title="Đăng xuất cả CLB" note={`${online} bạn đang đăng nhập sẽ cần đăng nhập lại`}>
          <Button type="button" variant="danger" className="!bg-paper" onClick={onRevoke}>
            <Icon name="logout" className="text-[20px]" />
            Đăng xuất cả CLB
          </Button>
        </Step>
        <Step
          number={3}
          title="Liên hệ người giữ quyền kỹ thuật"
          note={first ? `${first} trước${others.length > 0 ? `, rồi đến ${others.join(', ')}` : ''}` : 'Chưa có người nào khác giữ quyền này'}
        >
          {reachable && <ZaloButton phone={reachable.phoneNumber} text={contactText(reachable.fullName)} />}
        </Step>
        <Step number={4} title="Nếu lộ dữ liệu, báo cho cố vấn và Khoa" note="Báo ngay trong ngày" />
      </ol>
      <p className="border-t border-white/20 pt-3 text-[15px] text-white/80">
        Hướng dẫn khôi phục và lấy lại quyền nằm trong tài liệu vận hành. Bước cuối, bạn nhớ xóa lại dữ liệu của những bạn đã xin xóa.
      </p>
    </section>
  )
}

function DrillDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  const todayValue = toVnDatetimeInput(new Date()).slice(0, 10)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    setPending(true)
    errors.reset()
    try {
      await api('/admin/system/restore-drills', { body: { date: values.date, result: values.result, ...(values.note?.trim() ? { note: values.note } : {}) } })
      onClose()
      onSaved()
      toast('Đã ghi lần thử khôi phục')
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Ghi nhận đã thử khôi phục" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="admin-body grid gap-3">
          {errors.message && <p role="alert" className="admin-note admin-note-red !mb-0">{errors.message}</p>}
          <label className={labelClass}>
            Ngày đã thử
            <input type="date" name="date" className={inputClass} defaultValue={todayValue} max={todayValue} aria-invalid={!!errors.fields.date} />
            <FieldError messages={errors.fields.date} />
          </label>
          <label className={labelClass}>
            Kết quả
            <select name="result" className={inputClass} defaultValue="success" aria-invalid={!!errors.fields.result}>
              <option value="success">Khôi phục được</option>
              <option value="failure">Chưa được</option>
            </select>
            <FieldError messages={errors.fields.result} />
          </label>
          <label className={labelClass}>
            Ghi chú (nếu có)
            <textarea name="note" className={`${inputClass} min-h-20 resize-y`} maxLength={500} aria-invalid={!!errors.fields.note} />
            <FieldError messages={errors.fields.note} />
          </label>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>{pending ? 'Đang lưu…' : 'Lưu'}</Button>
        </div>
      </form>
    </AdminModal>
  )
}
