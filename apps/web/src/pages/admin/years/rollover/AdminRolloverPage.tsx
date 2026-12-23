import { type FormEvent, type ReactNode, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { yearLabel } from '../../../../lib/clubYear'
import { formatDate, formatDayMonth } from '../../../../lib/format'
import { fieldErrors } from '../../../../lib/formErrors'
import { progressText, type Rollover, type RolloverMember, rolloverSteps, type Step } from './rollover'

/** PAGE-MGT-YEAR-07: năm bước khép năm cũ, mở năm mới. Mỗi bước tính từ dữ liệu thật nên làm dần được. */
export function AdminRolloverPage() {
  const { data, loading, error, reload } = useApi<Rollover>('/admin/years/rollover')
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {data && <Steps key={data.year} data={data} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function Steps({ data, reload }: { data: Rollover; reload: () => void }) {
  const steps = rolloverSteps(data)
  /** bước đang mở: mặc định là bước đầu tiên chưa xong; bấm vào bước nào thì theo bước đó */
  const [picked, setPicked] = useState<number | null>()
  const open = picked === undefined ? steps.find((step) => step.state !== 'DONE')?.number : picked
  const handoverLink = (
    <Link to={`/admin/years/${data.year + 1}/handover`} className={buttonClass('outline')}>
      <Icon name="swap_horiz" className="text-[20px]" />
      Mở bàn giao
    </Link>
  )
  const lesson = data.lessons.missing[0]
  const side: Partial<Record<number, ReactNode>> = {
    2: lesson && (
      <Link to={`/admin/events/${lesson.id}/summary`} className={buttonClass('outline')}>
        <Icon name="edit_note" className="text-[20px]" />
        Viết tiếp
      </Link>
    ),
    4: handoverLink,
  }
  const body: Record<number, ReactNode> = {
    1: <Numbers data={data} />,
    2: <Lessons data={data} />,
    3: <Members data={data} reload={reload} />,
    4: (
      <p>
        {data.handover.status === 'DRAFT'
          ? 'Bạn chọn người mới, giao việc đang dở và đồ dùng chung ở trang Bàn giao. Ban cũ chỉ thôi quyền khi người mới đã bấm Đã nhận.'
          : 'Bàn giao đã lên lịch rồi. Bạn mở ra để xem bạn nào chưa bấm Đã nhận nhé.'}
      </p>
    ),
    5: <OpenYear data={data} unfinished={steps.filter((step) => step.number < 5 && step.state !== 'DONE')} onLater={() => setPicked(null)} />,
  }

  return (
    <>
      <header className="mb-3.5 flex items-center gap-4">
        <img src="/assets/mascot/nhom_bangiao.webp" alt="" className="h-24 w-auto max-sm:h-16" />
        <div className="min-w-0">
          {!data.canOpen && <span className="admin-badge admin-badge-gold">Xem trước: tháng 10/{data.year + 1}</span>}
          <h1 className="font-display text-[30px] font-bold leading-tight max-sm:text-[23px]">Khép năm {yearLabel(data.year)}, mở năm mới</h1>
          <p className="text-muted">{progressText(data, steps)}</p>
        </div>
      </header>
      <ol className="grid gap-2.5">
        {steps.map((step) => (
          <StepCard key={step.number} step={step} open={open === step.number} onToggle={() => setPicked(open === step.number ? null : step.number)} side={side[step.number]}>
            {body[step.number]}
          </StepCard>
        ))}
      </ol>
    </>
  )
}

function StepCard({ step, open, onToggle, side, children }: { step: Step; open: boolean; onToggle: () => void; side: ReactNode; children: ReactNode }) {
  const id = useId()
  const tone = step.state === 'DONE' ? 'bg-apc-blue text-paper' : step.state === 'DOING' ? 'bg-apc-gold text-ink' : 'bg-soft text-muted'
  return (
    <li className={`rounded-[14px] ${open ? 'border-2 border-apc-blue' : 'border border-[#d5dde8]'}`}>
      <div className="relative flex min-h-[82px] items-center gap-3.5 px-4 py-3 max-sm:flex-wrap">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-extrabold ${tone}`}>
          {step.state === 'DONE' ? <Icon name="check" className="text-[22px]" /> : step.number}
          <span className="sr-only">{step.state === 'DONE' ? 'Đã xong' : step.state === 'DOING' ? ', đang làm' : ', chưa làm'}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-extrabold leading-snug">
            {/* Cả dòng bấm được, nút bên phải nằm trên lớp này. */}
            <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="text-left after:absolute after:inset-0 after:rounded-[13px]">
              {step.title}
            </button>
          </h2>
          <p className="text-[15px] text-muted">{step.note}</p>
        </div>
        {side && <div className="relative z-[1] max-sm:order-last max-sm:basis-full max-sm:pl-[54px]">{side}</div>}
        <Icon name={open ? 'expand_less' : 'expand_more'} className="text-[24px]" />
      </div>
      <div id={id} hidden={!open} className="border-t border-[#d5dde8] py-3 pl-[70px] pr-4 max-sm:pl-4">
        {children}
      </div>
    </li>
  )
}

function Row({ to, icon, title, note, gold = false }: { to: string; icon: string; title: string; note: string; gold?: boolean }) {
  return (
    <li className="border-t border-[#d5dde8]">
      <Link to={to} className="flex min-h-[46px] items-center gap-2.5 py-1.5 text-ink no-underline hover:text-apc-blue">
        <Icon name={icon} className={`text-[21px] ${gold ? 'text-[#6b4700]' : 'text-apc-blue'}`} />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <b>{title}</b> <span className="text-muted">{note}</span>
        </span>
        <Icon name="chevron_right" className="text-[20px]" />
      </Link>
    </li>
  )
}

const Have = ({ children }: { children: string }) => (
  <li className="flex min-h-[38px] items-center gap-2.5 font-bold">
    <span className="grid h-[21px] w-[21px] place-items-center rounded-[4px] bg-apc-blue text-paper">
      <Icon name="check" className="text-[17px]" />
    </span>
    {children}
  </li>
)

function Numbers({ data }: { data: Rollover }) {
  const { missing, hasReport, nextPlan, year } = data
  return (
    <>
      {(missing.length > 0 || !hasReport) && (
        <>
          <h3 className="pb-1.5 font-extrabold">Còn thiếu, bấm vào để mở đúng buổi</h3>
          <ul className="mb-3">
            {missing.map((item) =>
              item.kind === 'ATTENDANCE' ? (
                <Row key={`a${item.id}`} gold to={`/admin/events/${item.id}/attendance`} icon="how_to_reg" title={`${item.title} ${formatDayMonth(item.startAt)}`} note="chưa chốt điểm danh" />
              ) : (
                <Row key={`r${item.id}`} gold to={`/admin/events/${item.id}/prep`} icon="summarize" title={item.title} note="thiếu báo cáo" />
              ),
            )}
            {!hasReport && <Row gold to={`/admin/reports?year=${year}&term=0`} icon="summarize" title="Báo cáo năm" note="chưa có bản đã nộp" />}
          </ul>
        </>
      )}
      <h3 className="font-extrabold">Đã có</h3>
      <ul className="mb-1">
        {hasReport && <Have>Báo cáo năm</Have>}
        <Have>Danh sách thành viên</Have>
      </ul>
      <ul>
        <Row
          gold
          to={`/admin/plan?year=${year + 1}`}
          icon="event_note"
          title="Kế hoạch năm sau"
          note={nextPlan.programs > 0 ? `đã có ${nextPlan.programs} việc` : `chưa có việc nào, bạn chép từ ${yearLabel(year)} cho nhanh nhé`}
        />
      </ul>
    </>
  )
}

function Lessons({ data: { lessons } }: { data: Rollover }) {
  if (lessons.missing.length === 0) return <p>{lessons.total > 0 ? 'Buổi lớn nào cũng có lời dặn rồi, cảm ơn bạn nhé.' : 'Khi các buổi trong kế hoạch diễn ra xong, tụi mình sẽ nhắc bạn viết lời dặn ở đây.'}</p>
  return (
    <>
      <h3 className="pb-1.5 font-extrabold">Các buổi chưa có lời dặn</h3>
      <ul>
        {lessons.missing.map((event) => (
          <Row key={event.id} to={`/admin/events/${event.id}/summary`} icon="edit_note" title={event.title} note={formatDate(event.startAt)} />
        ))}
      </ul>
    </>
  )
}

const FIRST = 8

function Members({ data, reload }: { data: Rollover; reload: () => void }) {
  const toast = useToast()
  const [all, setAll] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const waiting = data.members.filter((member) => !member.choice)
  // Bạn chưa chọn đứng trước, bấm xong thì cả dòng xuống nhóm dưới.
  const sorted = [...waiting, ...data.members.filter((member) => member.choice)]
  const shown = all ? sorted : sorted.slice(0, FIRST)

  async function stay(members: readonly RolloverMember[], value: boolean) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await api(`/admin/years/${data.year}/rollover/members`, { method: 'PUT', body: { userIds: members.map(({ id }) => id), stay: value } })
      if (members.length > 1) toast(`Đã ghi ${members.length} bạn ở lại`)
      reload()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    }
    setSaving(false)
  }

  return (
    <>
      <p className="mb-2 text-muted">Bạn nào ra trường thì bạn mở hồ sơ, chọn Thao tác rồi Ra trường, để giao lại việc bạn ấy đang giữ luôn nhé.</p>
      {error && (
        <p role="alert" className="admin-note admin-note-red">
          {error}
        </p>
      )}
      <ul>
        {shown.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#d5dde8] py-2">
            <PersonAvatar name={member.fullName} src={member.avatarUrl} size={36} />
            <span className="min-w-0 flex-1 basis-[160px] leading-snug">
              <b className="block [overflow-wrap:anywhere]">{member.fullName}</b>
              <span className="text-[14.5px] text-muted">{[member.department, member.cohort].filter(Boolean).join(', ')}</span>
            </span>
            {member.choice === 'LEAVE' ? (
              <span className="admin-badge admin-badge-gold">Ra trường</span>
            ) : (
              <span className="flex gap-2">
                <Button variant={member.choice === 'STAY' ? 'blue' : 'outline'} aria-pressed={member.choice === 'STAY'} disabled={saving} onClick={() => stay([member], member.choice !== 'STAY')}>
                  {member.choice === 'STAY' && <Icon name="check" className="text-[20px]" />}
                  Ở lại<span className="sr-only">: {member.fullName}</span>
                </Button>
                <Link to={`/admin/members/${member.id}`} className={buttonClass('outline')}>
                  Ra trường<span className="sr-only">: {member.fullName}</span>
                </Link>
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d5dde8] pt-3">
        {sorted.length > FIRST ? (
          <button type="button" className="min-h-11 font-extrabold text-apc-blue hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Thu gọn' : `Xem hết ${sorted.length} bạn`}
          </button>
        ) : (
          <span />
        )}
        {waiting.length > 1 && (
          <Button variant="outline" disabled={saving} onClick={() => stay(waiting, true)}>
            <Icon name="done_all" className="text-[20px]" />
            {waiting.length} bạn chưa chọn đều ở lại
          </Button>
        )}
      </div>
    </>
  )
}

const TARGETS = [
  { name: 'programs', label: 'Chương trình' },
  { name: 'visits', label: 'Lượt tham gia' },
  { name: 'posts', label: 'Bài viết' },
] as const

function OpenYear({ data, unfinished, onLater }: { data: Rollover; unfinished: readonly Step[]; onLater: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [values, setValues] = useState(() => Object.fromEntries(TARGETS.map(({ name }) => [name, String(data.targets[name] ?? '')])))
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [asking, setAsking] = useState(false)
  const label = yearLabel(data.year)
  const next = yearLabel(data.year + 1)

  async function openYear() {
    try {
      await api(`/admin/years/${data.year}/rollover`, { body: Object.fromEntries(TARGETS.map(({ name }) => [name, values[name]!.trim() === '' ? null : Number(values[name])])) })
    } catch (caught) {
      setErrors(fieldErrors(caught))
      throw caught
    }
    toast(`Đã mở năm học ${next}. Chúc cả nhà một năm thật vui!`)
    navigate(`/admin/years/${data.year}`)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const wrong = TARGETS.filter(({ name }) => !/^\d{0,7}$/.test(values[name]!.trim()))
    setErrors(Object.fromEntries(wrong.map(({ name }) => [name, ['Ô này chỉ nhận số thôi bạn nhé.']])))
    if (wrong.length === 0) setAsking(true)
  }

  return (
    <>
      <form noValidate onSubmit={handleSubmit}>
        <h3 className="mb-1.5 font-extrabold">Chỉ tiêu năm mới</h3>
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          {TARGETS.map(({ name, label: text }) => (
            <label key={name} className={labelClass}>
              {text}
              <input inputMode="numeric" name={name} className={inputClass} value={values[name]} placeholder="Chưa đặt" aria-invalid={!!errors[name]} onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
              <FieldError messages={errors[name]} />
            </label>
          ))}
        </div>
        <p className="mb-3 flex items-center gap-2 rounded-[9px] bg-apc-gold-pale px-3.5 py-2.5 font-bold">
          <Icon name="lock_clock" className="text-[22px] text-[#6b4700]" />
          Khi bạn bấm Mở năm mới, năm {label} sẽ khóa lại và chỉ để xem.
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!data.canOpen && <p className="mr-auto text-muted">Từ {formatDate(data.opensAt)} bạn mới mở năm mới được, giờ cứ làm dần các bước trên nhé.</p>}
          <Button type="button" variant="outline" onClick={onLater}>
            Để sau
          </Button>
          <Button type="submit" disabled={!data.canOpen} className="max-sm:w-full max-sm:whitespace-normal max-sm:!px-2 max-sm:!text-[14.5px]">
            <Icon name="redo" className="text-[20px]" />
            Mở năm {next} và khóa năm cũ
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={asking}
        title={`Mở năm ${next}?`}
        description={
          <>
            {unfinished.length > 0 && (
              <>
                <p>Bạn còn {unfinished.length} bước chưa xong:</p>
                <ul className="my-2 list-disc pl-5 font-bold">
                  {unfinished.map((step) => (
                    <li key={step.number}>{step.title}</li>
                  ))}
                </ul>
              </>
            )}
            <p>Số liệu, danh sách thành viên và Ban Chủ nhiệm của năm {label} sẽ được giữ lại rồi khóa. Khi cần sửa, bạn vẫn mở lại được ở trang năm đó.</p>
          </>
        }
        confirmLabel="Mở năm mới"
        cancelLabel="Để sau"
        reason="none"
        danger={unfinished.length > 0}
        onConfirm={openYear}
        onClose={() => setAsking(false)}
        onReload={() => window.location.reload()}
      />
    </>
  )
}
