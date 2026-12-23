import { type FormEvent, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { FieldError } from '../../../components/FieldError'
import { FilterSelect } from '../../../components/FilterSelect'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDate } from '../../../lib/format'
import { copyText } from '../../../lib/zalo'
import { departmentText } from '../events/eventText'
import { type Level, LEVELS, newest, periodLabel, type Person, praiseOf, praiseText, type Review, type Reviews } from './reviews'

const FAILED = 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.'
const message = (caught: unknown) => (caught instanceof ApiError ? caught.message : FAILED)

/** Ở màn "chưa chọn", số bạn đã chọn hiện sẵn để so mức. */
const PREVIEW = 3
const GRID = 'grid gap-x-3.5 gap-y-2.5 px-4 md:grid-cols-[minmax(0,1.45fr)_100px_minmax(0,1.15fr)_268px]'

type RowProps = { person: Person; canEdit: boolean; saving: boolean; error: string | undefined; onPick: (level: Level) => void }

function PersonRow({ person, canEdit, saving, error, onPick }: RowProps) {
  const { fullName, department, present, total, work, review, paused } = person
  return (
    <li className={`${GRID} min-h-[78px] items-center border-t border-[#d5dde8] py-3 md:py-1.5`}>
      <span className="flex min-w-0 items-center gap-[11px]">
        <PersonAvatar name={fullName} src={person.avatarUrl} size={42} />
        <span className="min-w-0 leading-[1.3]">
          <b className="[overflow-wrap:anywhere]">{fullName}</b>
          <span className="block text-[14.5px] text-muted">{department ? departmentText(department.name) : 'Chưa vào ban nào'}</span>
        </span>
      </span>
      <span className="flex items-center gap-[9px] max-md:max-w-[220px]">
        <span className="text-muted md:sr-only">Có mặt</span>
        <b className="min-w-7">
          {present}/{total}
        </b>
        <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-soft">
          <span className="block h-full rounded-full bg-apc-blue" style={{ width: `${total > 0 ? (present / total) * 100 : 0}%` }} />
        </span>
      </span>
      <span className={`text-[15px] leading-[1.35] ${work ? '' : 'text-muted'}`}>{work ?? 'Chưa ghi việc nào'}</span>
      {paused ? (
        <span className="font-bold text-muted md:text-right">Tạm nghỉ, để kỳ sau</span>
      ) : (
        <span role="group" aria-label={`Mức của ${fullName}`} aria-busy={saving} className="flex gap-1.5 md:justify-end">
          {LEVELS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={review?.level === value}
              disabled={!canEdit}
              className={`min-h-11 whitespace-nowrap rounded-[9px] px-3 text-[14.5px] font-extrabold max-md:flex-1 md:min-h-10 ${
                review?.level === value ? 'bg-apc-blue text-paper' : `bg-soft text-ink ${canEdit ? 'hover:bg-apc-blue-pale' : 'opacity-60'}`
              }`}
              onClick={() => onPick(value)}
            >
              {label}
            </button>
          ))}
        </span>
      )}
      {error && (
        <p role="alert" className="col-span-full pb-1.5 text-[15px] font-bold text-apc-red-deep">
          {error}
        </p>
      )}
    </li>
  )
}

/** Sửa lý do khen; để trống thì dùng lại câu soạn sẵn. */
function PraiseDialog({ person, onSave, onClose }: { person: Person; onSave: (praise: string) => Promise<void>; onClose: () => void }) {
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const praise = String(new FormData(event.currentTarget).get('praise')).trim()
    setSaving(true)
    errors.reset()
    try {
      await onSave(praise)
      onClose()
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }
  return (
    <AdminModal small title={`Lý do khen ${person.fullName}`} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={handleSubmit}>
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red">
            {errors.message}
          </p>
        )}
        <label className={labelClass}>
          Lý do
          <textarea name="praise" rows={3} maxLength={200} className={inputClass} defaultValue={praiseOf(person)} aria-invalid={!!errors.fields.praise} />
          <FieldError messages={errors.fields.praise} />
        </label>
        <p className="mt-2 text-muted">Nếu bạn để trống, tụi mình sẽ dùng câu soạn sẵn: {person.suggestion}.</p>
        <div className="admin-actions mt-3">
          <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu lý do'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** PAGE-MGT-YEAR-03: chọn mức cho từng bạn, đề nghị khen thưởng, Ban Chủ nhiệm chốt. */
export function AdminReviewsPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const toast = useToast()
  const year = /^20\d{2}$/.test(params.get('year') ?? '') ? params.get('year') : 'current'
  const term = /^[1-3]$/.test(params.get('term') ?? '') ? params.get('term') : 'current'
  const { data, loading, refreshing, error, reload } = useApi<Reviews>(`/admin/years/${year}/reviews/${term}`, undefined, { keepPrevious: true })
  /** mức vừa lưu ở máy này, theo kỳ và người */
  const [saved, setSaved] = useState<Record<string, Review>>({})
  const [saving, setSaving] = useState<readonly string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [waitingOnly, setWaitingOnly] = useState(true)
  const [department, setDepartment] = useState('')
  const [dialog, setDialog] = useState<{ type: 'finalize' | 'copy' | 'certify' } | { type: 'praise'; id: string }>()
  const [filling, setFilling] = useState(false)

  const isBoard = hasRole(user, 'BOARD')
  const path = data && `/admin/years/${data.year}/reviews/${data.term}`
  const keyOf = (id: string) => `${path}/${id}`
  const everyone = data?.items ?? []
  const departments = [...new Map(everyone.flatMap((item) => (item.department ? [[item.department.id, item.department.name] as const] : [])))].sort((a, b) => a[1].localeCompare(b[1], 'vi'))
  const inView = everyone.filter((item) => !department || item.department?.id === department)
  const live = (item: Person): Person => ({ ...item, review: newest(item.review, saved[keyOf(item.id)]) })
  const people = inView.map(live)
  const isLeft = (item: Person) => !item.review && !item.paused
  const left = people.filter(isLeft).length
  // Chốt là chốt cả CLB, nên đếm mọi ban kể cả khi đang lọc một ban.
  const leftInClub = everyone.map(live).filter(isLeft).length
  // Chọn xong thì bạn ấy vẫn đứng yên chỗ cũ tới lần tải sau, để hàng dưới không nhảy lên ngay chỗ đang bấm.
  const waiting = inView.filter(isLeft).map(live)
  const rank = (item: Person) => LEVELS.findIndex(({ value }) => value === item.review?.level)
  const chosen = inView
    .filter((item) => item.review && !item.paused)
    .sort((a, b) => rank(a) - rank(b))
    .map(live)
  const shown = waitingOnly ? [...waiting, ...chosen.slice(0, PREVIEW)] : people
  const praised = people.filter((item) => item.review?.level === 'HIGH')
  const listed = praised.filter((item) => item.review?.praised)
  // Cấp giấy là cho cả CLB, nên cũng đếm mọi ban.
  const uncertified = everyone.map(live).filter((item) => item.review?.praised && !item.review.certified).length
  const allCertified = uncertified === 0 && everyone.some((item) => live(item).review?.praised)

  /** Lưu một thay đổi của một bạn; lỗi thì ném ra cho nơi gọi. */
  async function put(person: Person, change: { level?: Level; praised?: boolean; praise?: string }) {
    const review = await api<Review>(`${path}/${encodeURIComponent(person.id)}`, { method: 'PUT', body: { ...change, updatedAt: person.review?.updatedAt ?? null } })
    setSaved((current) => ({ ...current, [keyOf(person.id)]: review }))
  }

  async function change(person: Person, input: { level?: Level; praised?: boolean }) {
    const key = keyOf(person.id)
    if (saving.includes(key) || (input.level && input.level === person.review?.level)) return
    setSaving((current) => [...current, key])
    setErrors(({ [key]: _old, ...rest }) => rest)
    try {
      await put(person, input)
    } catch (caught) {
      setErrors((current) => ({ ...current, [key]: message(caught) }))
      if (caught instanceof ApiError && caught.status === 409) reload()
    } finally {
      setSaving((current) => current.filter((item) => item !== key))
    }
  }

  async function fill() {
    if (filling) return
    setFilling(true)
    try {
      const { count } = await api<{ count: number }>(`${path}/fill`, { body: department ? { departmentId: department } : {} })
      toast(`Đã đặt ${count} bạn là Đều đặn`)
      reload()
    } catch (caught) {
      toast(message(caught))
    } finally {
      setFilling(false)
    }
  }

  async function copyPraise() {
    if (await copyText(praiseText(data!, listed))) toast('Đã chép danh sách khen thưởng')
    else setDialog({ type: 'copy' })
  }

  const row = (person: Person) => (
    <PersonRow
      key={person.id}
      person={person}
      canEdit={!!data?.canEdit}
      saving={saving.includes(keyOf(person.id))}
      error={errors[keyOf(person.id)]}
      onPick={(level) => void change(person, { level })}
    />
  )
  const editing = dialog?.type === 'praise' ? people.find((item) => item.id === dialog.id) : undefined

  return (
    <main>
      <h1 className="sr-only">Đánh giá học kỳ</h1>
      <ListHead
        tabs={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={pillClass(waitingOnly)} aria-pressed={waitingOnly} onClick={() => setWaitingOnly(true)}>
              <Icon name="filter_alt" className="text-[19px]" />
              {left > 0 || !data ? `Còn ${data ? left : '…'} bạn chưa chọn` : 'Đã chọn đủ'}
            </button>
            <button type="button" className={pillClass(!waitingOnly)} aria-pressed={!waitingOnly} onClick={() => setWaitingOnly(false)}>
              {isBoard ? 'Cả CLB' : 'Cả ban'} {data && people.length}
            </button>
            {departments.length > 1 && (
              <FilterSelect label="Ban" value={department} onChange={setDepartment}>
                <option value="">Mọi ban</option>
                {departments.map(([id, name]) => (
                  <option key={id} value={id}>
                    {departmentText(name)}
                  </option>
                ))}
              </FilterSelect>
            )}
          </div>
        }
        extra={
          data && (
            <>
              <FilterSelect
                label="Học kỳ"
                icon="calendar_month"
                value={`${data.year}-${data.term}`}
                onChange={(value) => {
                  const [pickedYear, pickedTerm] = value.split('-')
                  setDepartment('')
                  setParams({ year: pickedYear!, term: pickedTerm! })
                }}
              >
                {data.periods.map((period) => (
                  <option key={`${period.year}-${period.term}`} value={`${period.year}-${period.term}`}>
                    {periodLabel(period)}
                  </option>
                ))}
              </FilterSelect>
              {data.finalizedAt && (
                <span className="flex min-h-11 items-center gap-1.5 font-bold text-muted">
                  <Icon name="lock" className="text-[20px]" />
                  Đã chốt {formatDate(data.finalizedAt)}
                </span>
              )}
            </>
          )
        }
        action={
          data?.canFinalize && (
            <Button type="button" onClick={() => setDialog({ type: 'finalize' })}>
              <Icon name="lock" className="text-[20px]" />
              Chốt đánh giá
            </Button>
          )
        }
      />
      <AsyncState
        loading={loading}
        error={error}
        empty={everyone.length === 0}
        emptyText="Chưa có bạn nào để đánh giá"
        emptyNote="Danh sách này lấy từ thành viên của năm học."
        refreshing={refreshing}
        onRetry={reload}
      >
        <div className="grid items-start gap-[18px] xl:grid-cols-[minmax(0,1fr)_330px]">
          <section aria-label="Mức đánh giá" className="overflow-hidden rounded-xl border border-[#d5dde8]">
            {data && !data.canEdit && (
              <p className="bg-apc-gold-pale px-4 py-3 font-bold">
                {data.locked ? 'Năm học này đã chốt nên bạn chỉ có thể xem lại.' : 'Đánh giá kỳ này đã chốt nên bạn chỉ có thể xem lại. Bạn nhắn Ban Chủ nhiệm nếu cần sửa nhé.'}
              </p>
            )}
            {data?.canEdit && left > 0 && (
              <div className="flex flex-wrap items-center gap-3 bg-apc-blue-pale px-4 py-2.5">
                <p className="flex-[1_1_260px] font-bold">Có {left} bạn chưa có mức đánh giá nên được xếp lên đầu để bạn tiện xem.</p>
                <Button type="button" variant="blue" disabled={filling || saving.length > 0} onClick={fill}>
                  <Icon name="done_all" className="text-[20px]" />
                  Đặt còn lại là Đều đặn
                </Button>
              </div>
            )}
            <div aria-hidden className={`${GRID} bg-soft py-[11px] text-[14px] font-extrabold uppercase text-muted max-md:hidden`}>
              <span>Bạn</span>
              <span>Có mặt</span>
              <span>Việc đã làm</span>
              <span className="text-right">Mức</span>
            </div>
            {waitingOnly ? (
              <>
                {waiting.length > 0 && <ul>{waiting.map(row)}</ul>}
                {chosen.length > 0 && (
                  <>
                    <h2 className="border-t border-[#d5dde8] bg-soft px-4 py-2.5 font-extrabold text-muted">Đã chọn {chosen.length} bạn</h2>
                    <ul>{chosen.slice(0, PREVIEW).map(row)}</ul>
                  </>
                )}
              </>
            ) : (
              <ul>{shown.map(row)}</ul>
            )}
            <div className="flex min-h-16 items-center justify-between gap-3 border-t border-[#d5dde8] px-4 text-[14.5px] text-muted">
              {shown.length} trên {people.length} bạn
              {shown.length < people.length && (
                <Button type="button" variant="text" onClick={() => setWaitingOnly(false)}>
                  <Icon name="expand_more" className="text-[20px]" />
                  Xem tất cả
                </Button>
              )}
            </div>
          </section>

          <aside className="grid gap-3.5">
            <section className="rounded-[14px] border border-[#d5dde8] px-4 pb-4 pt-[15px]">
              <h2 className="font-display text-[22px] font-bold leading-tight">Đề nghị khen thưởng</h2>
              <p className="mb-2 text-[14.5px] text-muted">Bạn được chọn Tích cực sẽ hiện ở đây</p>
              {praised.length === 0 && <p className="border-t border-[#d5dde8] py-3 text-muted">Chưa có bạn nào được chọn Tích cực.</p>}
              <ul>
                {praised.map((person) => (
                  <li key={person.id} className="flex items-center gap-2.5 border-t border-[#d5dde8] py-1.5">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1">
                      <input
                        type="checkbox"
                        aria-label={`Khen ${person.fullName}`}
                        className="h-[21px] w-[21px] shrink-0 accent-apc-blue"
                        checked={person.review!.praised}
                        disabled={!data?.canEdit}
                        onChange={(event) => void change(person, { praised: event.target.checked })}
                      />
                      <PersonAvatar name={person.fullName} src={person.avatarUrl} size={36} />
                      <span className="min-w-0 flex-1 leading-[1.3] [overflow-wrap:anywhere]">
                        <b>{person.fullName}</b>
                        <span className="block text-[14.5px] text-muted">{praiseOf(person)}</span>
                      </span>
                    </label>
                    {data?.canEdit && (
                      <button type="button" aria-label={`Sửa lý do khen ${person.fullName}`} className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-soft" onClick={() => setDialog({ type: 'praise', id: person.id })}>
                        <Icon name="edit" className="text-[19px]" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <Button type="button" variant="blue" className="mt-2.5 w-full" disabled={listed.length === 0} onClick={copyPraise}>
                <Icon name="content_copy" className="text-[20px]" />
                Chép danh sách khen thưởng
              </Button>
              {data?.canCertify && (
                <Button type="button" variant="outline" className="mt-2 w-full" disabled={uncertified === 0 || saving.length > 0} onClick={() => setDialog({ type: 'certify' })}>
                  <Icon name="workspace_premium" className="text-[20px]" />
                  {allCertified ? 'Đã cấp đủ giấy khen' : `Cấp giấy khen cho ${uncertified} bạn`}
                </Button>
              )}
            </section>
            <p className="flex gap-2.5 px-1.5 text-[14.5px] leading-normal text-muted">
              <Icon name="lock" className="text-[19px]" />
              Chỉ Ban Chủ nhiệm và trưởng ban mới xem được trang này. Bạn nào được khen sẽ thấy giấy ở mục Hành trình.
            </p>
          </aside>
        </div>
      </AsyncState>

      <ConfirmDialog
        open={dialog?.type === 'finalize'}
        title="Chốt đánh giá?"
        description={`${leftInClub > 0 ? `Hiện vẫn còn ${leftInClub} bạn chưa được chọn mức.` : 'Mọi bạn đều đã có mức.'} Sau khi chốt, Ban Chủ nhiệm vẫn có thể chỉnh sửa lại.`}
        confirmLabel="Chốt đánh giá"
        confirmIcon="lock"
        reason="none"
        onConfirm={async () => {
          await api(`${path}/finalize`, { method: 'POST' })
          reload()
          toast('Đã chốt đánh giá')
        }}
        onClose={() => setDialog(undefined)}
        onReload={reload}
      />
      <ConfirmDialog
        open={dialog?.type === 'certify'}
        title={`Cấp giấy khen cho ${uncertified} bạn?`}
        description="Mỗi bạn được đề nghị khen sẽ nhận thông báo và mở giấy ở mục Hành trình. Bạn xem lại lý do khen trước, vì lý do được in trên giấy."
        confirmLabel="Cấp giấy khen"
        reason="none"
        onConfirm={async () => {
          const { count } = await api<{ count: number }>(`${path}/certificates`, { method: 'POST' })
          reload()
          toast(`Đã cấp giấy khen cho ${count} bạn`)
        }}
        onClose={() => setDialog(undefined)}
        onReload={reload}
      />
      {editing && <PraiseDialog person={editing} onSave={(praise) => put(editing, { praise })} onClose={() => setDialog(undefined)} />}
      {dialog?.type === 'copy' && data && (
        <AdminModal small title="Danh sách khen thưởng" onClose={() => setDialog(undefined)}>
          <CopyMessage text={praiseText(data, listed)} label={`${listed.length} bạn`} />
        </AdminModal>
      )}
    </main>
  )
}
