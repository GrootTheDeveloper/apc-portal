import { type FormEvent, type ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api } from '../../../lib/api'
import { eventPhoto } from '../../../lib/eventVisual'
import { formatDate, formatDayMonth, formatWeekday } from '../../../lib/format'
import { uploadedImage } from '../../../lib/image'
import { ADMIN_MENU, hasPage } from '../../../lib/menu'
import { capacityValue, needsNoSeat, toEventForm, toEventPayload } from './eventForm'
import { EventHeader } from './EventHeader'
import { EventOptionsDialog, type OptionGroup } from './EventOptionsDialog'
import { canDecide, changeNews, departmentText, lowerFirst, midSentence, placeText, rangeText, restoreDaysLeft } from './eventText'
import { FormAlert } from './fields'
import { type AdminEvent, type AdminEventDetail, AUDIENCE_LABELS, CONTEST_TYPE, PAPER_LABELS } from './types'
import { useEventDepartments } from './useEventDepartments'
import { useEventDialogs } from './useEventDialogs'

/** PAGE-MGT-EVT-03: tab Thông tin của một buổi. Sai mã hoặc buổi của ban khác đều là 404. */
export function AdminEventDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data: event, loading, error, reload } = useApi<AdminEventDetail>(id ? `/admin/events/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {event && <EventInfo key={event.id} event={event} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function EventInfo({ event: loaded, reload }: { event: AdminEventDetail; reload: () => void }) {
  const { event, saved, open, dialogs } = useEventDialogs(loaded, reload)
  const departments = useEventDepartments()
  const toast = useToast()
  const [options, setOptions] = useState<OptionGroup | null>(null)
  const [uploadingRules, setUploadingRules] = useState(false)

  const editable = event.status === 'DRAFT' || event.status === 'PUBLISHED'
  const contest = event.eventType === CONTEST_TYPE
  const noSeat = needsNoSeat(event)

  async function patch(body: Record<string, unknown>, notice = 'Đã lưu thay đổi') {
    saved(await api<AdminEvent>(`/admin/events/${event.id}`, { method: 'PATCH', body: { ...body, updatedAt: event.updatedAt } }))
    toast(notice)
  }
  const editOptions = (group: OptionGroup) => (editable ? () => setOptions(group) : undefined)

  return (
    <>
      <EventHeader event={event} open={open} onSaved={saved} />
      <Notices event={event} onNotice={() => open('notice')} onReschedule={() => open('reschedule')} />

      <div className="grid items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 font-bold text-muted max-sm:basis-[150px] max-sm:text-[15px] max-sm:leading-snug">{!editable ? 'Buổi này không sửa được nữa' : event.status === 'DRAFT' ? 'Bản nháp, khách chưa thấy' : 'Sửa tại chỗ, trang khách cập nhật ngay'}</p>
            <Link to={`/admin/events/${event.id}/preview`} className={buttonClass('outline')}>
              <Icon name="visibility" className="text-[20px]" />
              Xem như khách
            </Link>
          </div>

          <article className="overflow-hidden rounded-2xl border border-[#D5DDE8]">
            <div className="relative">
              <img {...uploadedImage(eventPhoto(event.eventType, event.coverImageUrl), '(min-width: 1024px) 812px, 100vw')} alt="Ảnh bìa của buổi" width={812} height={230} className="h-[180px] w-full object-cover sm:h-[230px]" />
              {editable && (
                <Button type="button" variant="outline" className="!absolute bottom-3.5 right-3.5" onClick={() => setOptions('cover')}>
                  <Icon name="image" className="text-[20px]" />
                  Đổi ảnh
                </Button>
              )}
            </div>
            <div className="p-4 sm:px-[22px] sm:py-[18px]">
              <p className="mb-3 flex flex-wrap gap-1.5">
                <span className="admin-badge admin-badge-gold">{event.eventType}</span>
                <span className="admin-badge admin-badge-blue">{event.audience === 'DEPARTMENT' ? departmentText(event.department?.name) : AUDIENCE_LABELS[event.audience]}</span>
                {event.seriesName && <span className="admin-badge">Chuỗi {event.seriesName}</span>}
              </p>

              <ul className="mb-1.5 grid gap-x-6 sm:grid-cols-2">
                <InfoRow icon="calendar_month" onEdit={editable ? () => open('reschedule') : undefined} editLabel="Đổi ngày giờ">
                  {contest && event.qualifierStartAt ? `Chung kết ${lowerFirst(rangeText(event))}` : rangeText(event)}
                </InfoRow>
                <InfoRow icon="location_on" onEdit={editable ? () => open('reschedule') : undefined} editLabel="Đổi địa điểm">
                  {capitalize(placeText(event))}
                </InfoRow>
                {contest && event.qualifierStartAt && event.qualifierEndAt && (
                  <InfoRow icon="flag" onEdit={editable ? () => open('reschedule') : undefined} editLabel="Đổi ngày giờ sơ loại">
                    Sơ loại {lowerFirst(rangeText({ startAt: event.qualifierStartAt, endAt: event.qualifierEndAt }))}
                  </InfoRow>
                )}
                {contest && event.registrationClosesAt && (
                  <InfoRow icon="event_available" onEdit={editable ? () => open('reschedule') : undefined} editLabel="Đổi hạn đăng ký">
                    Nhận đăng ký tới {lowerFirst(formatWeekday(event.registrationClosesAt))}
                  </InfoRow>
                )}
                <InlineField
                  icon="groups"
                  label="Số chỗ"
                  editable={editable}
                  type="number"
                  blank={event.audience === 'PUBLIC' ? 'Để trống là không giới hạn' : 'Để trống là khỏi giữ chỗ'}
                  onReload={reload}
                  value={event.capacity === null ? '' : String(event.capacity)}
                  save={(value) => patch({ capacity: capacityValue(value) })}
                  field="capacity"
                >
                  {noSeat ? 'Không cần giữ chỗ, ai cũng tới được' : event.capacity === null ? `${event.registeredCount} bạn đã ${contest ? 'đăng ký' : 'giữ chỗ'}, không giới hạn` : `${event.registeredCount} trên ${event.capacity} chỗ, còn ${Math.max(0, event.capacity - event.registeredCount)}`}
                </InlineField>
                <InlineField icon="person" label="Người trả lời câu hỏi" editable={editable} value={event.contactPoint ?? ''} save={(value) => patch({ contactPoint: value })} field="contactPoint" onReload={reload}>
                  {event.contactPoint ? `Hỏi ${event.contactPoint} nếu cần` : <Empty>Chưa có người trả lời câu hỏi</Empty>}
                </InlineField>
                <InfoRow icon="handshake" onEdit={editOptions('partner')} editLabel="Sửa đơn vị đồng hành">
                  {event.partner ? `Đồng hành: ${event.partner.name}` : <Empty>Chưa có đơn vị đồng hành</Empty>}
                </InfoRow>
                <InlineField icon="backpack" label="Mang theo gì" editable={editable} value={event.bringNote ?? ''} save={(value) => patch({ bringNote: value })} field="bringNote" onReload={reload}>
                  {event.bringNote ? `Mang ${midSentence(event.bringNote.replace(/^mang\s+/i, ''))}` : <Empty>Chưa ghi cần mang gì</Empty>}
                </InlineField>
                {contest && (
                  <InfoRow icon="gavel" onEdit={editable ? () => setUploadingRules(true) : undefined} editLabel={event.rulesFile ? 'Đổi thể lệ' : 'Đính thể lệ'}>
                    {event.rulesFile ? (
                      <a href={`/api/public/files/${event.rulesFile.id}`} target="_blank" rel="noreferrer" className="text-apc-blue underline [overflow-wrap:anywhere]">
                        Thể lệ: {event.rulesFile.originalName}
                      </a>
                    ) : (
                      <Empty>Chưa có thể lệ PDF</Empty>
                    )}
                  </InfoRow>
                )}
              </ul>
              {editable && <p className="mb-3 text-[14.5px] text-muted">Bấm biểu tượng bút chì cạnh ngày giờ hoặc phòng để mở hộp Đổi giờ hoặc phòng, trong đó có bước báo cho người đã giữ chỗ.</p>}

              <Description event={event} editable={editable} save={(description) => patch({ description })} onReload={reload} />
            </div>
          </article>
        </div>

        <aside className="rounded-xl border border-[#D5DDE8] p-4">
          <h2 className="mb-2 text-[14.5px] font-extrabold uppercase text-muted">Ai phụ trách</h2>
          <ul className="grid gap-3">
            <li className="flex items-center gap-2.5">
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#DCE9FA] text-[#0B4A94]">
                <Icon name="diversity_3" className="text-[21px]" />
              </span>
              <p className="min-w-0 leading-snug">
                <b className="block">{departmentText(event.department?.name)}</b>
                <span className="text-[14.5px] text-muted">{event.department ? 'Trưởng ban này điểm danh được' : 'Ban Chủ nhiệm điểm danh'}</span>
              </p>
            </li>
            {event.contactPoint && (
              <li className="flex items-center gap-2.5">
                <PersonAvatar name={event.contactPoint} size={36} />
                <p className="min-w-0 leading-snug">
                  <b className="block [overflow-wrap:anywhere]">{event.contactPoint}</b>
                  <span className="text-[14.5px] text-muted">Trả lời câu hỏi</span>
                </p>
              </li>
            )}
            {event.speaker && (
              <li className="flex items-center gap-2.5">
                <PersonAvatar name={event.speaker} size={36} />
                <p className="min-w-0 leading-snug">
                  <b className="block [overflow-wrap:anywhere]">{event.speaker}</b>
                  <span className="text-[14.5px] text-muted">Đứng lớp</span>
                </p>
              </li>
            )}
          </ul>
          {hasPage(ADMIN_MENU, '/admin/events/:id/prep') && <p className="mt-3 text-[14.5px] text-muted">Bạn cập nhật phần ban tổ chức và CLB ở tab Chuẩn bị.</p>}
          <p className="mt-3 border-t border-[#D5DDE8] pt-3 text-[14.5px] text-muted">
            {event.createdBy.fullName} tạo ngày {formatDate(event.createdAt)}
          </p>
        </aside>
      </div>

      {options && (
        <EventOptionsDialog
          values={toEventForm(event)}
          departments={departments}
          group={options}
          onClose={() => setOptions(null)}
          onReload={reload}
          onSave={async (values) => {
            // Quản lý ban không gửi đối tượng; ngày giờ không đổi ở hộp này nên không phải báo ai.
            await patch(toEventPayload(values, { lockAudience: true }))
            setOptions(null)
          }}
        />
      )}
      {uploadingRules && (
        <RulesDialog
          current={event.rulesFile}
          onClose={() => setUploadingRules(false)}
          onReload={reload}
          onSave={async (rulesFileId) => {
            await patch({ rulesFileId }, rulesFileId ? 'Đã đính thể lệ' : 'Đã gỡ thể lệ')
            setUploadingRules(false)
          }}
        />
      )}
      {dialogs}
    </>
  )
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const Empty = ({ children }: { children: ReactNode }) => <span className="font-normal text-muted">{children}</span>

/** Các dải nhắc ở đầu trang: khách chưa được báo, giấy bị trường trả lại, buổi đang hoãn hoặc đã hủy. */
function Notices({ event, onNotice, onReschedule }: { event: AdminEventDetail; onNotice: () => void; onReschedule: () => void }) {
  const { user } = useAuth()
  const daysLeft = restoreDaysLeft(event)
  return (
    // Điện thoại: các dải liền thành một khối, mỗi việc một hàng với nút ở bên phải.
    <div className="max-sm:mb-3 max-sm:divide-y-2 max-sm:divide-paper max-sm:overflow-hidden max-sm:rounded-xl max-sm:empty:hidden">
      {event.status === 'CANCELLED' && (
        <Strip icon="event_busy" red>
          Buổi này đã hủy{event.cancelledAt && ` ngày ${formatDayMonth(event.cancelledAt)}`}
          {event.cancelReason && ` vì ${midSentence(event.cancelReason.replace(/\.$/, ''))}`}. {daysLeft !== null && (canDecide(user, event) ? 'Bạn có thể khôi phục ở nút Thao tác.' : 'Nếu cần mở lại, bạn nhờ Ban Chủ nhiệm khôi phục giúp nhé.')}
        </Strip>
      )}
      {event.status === 'PUBLISHED' && event.postponedAt && (
        <Strip
          icon="pause_circle"
          action={
            <Button type="button" variant="blue" onClick={onReschedule}>
              <Icon name="calendar_month" className="text-[20px]" />
              Đặt ngày mới
            </Button>
          }
        >
          Buổi này đang hoãn{event.postponeReason && ` vì ${midSentence(event.postponeReason.replace(/\.$/, ''))}`}. {event.registeredCount > 0 && `${event.registeredCount} chỗ vẫn được giữ.`}
        </Strip>
      )}
      {event.pendingNotices > 0 && (
        <Strip
          icon="campaign"
          action={
            <Button type="button" variant="blue" onClick={onNotice}>
              <Icon name="chat" className="text-[20px]" />
              Báo tiếp
            </Button>
          }
        >
          Còn {event.pendingNotices} khách chưa được báo {changeNews(event)}
        </Strip>
      )}
      {event.returnedPapers.map((paper) => (
        <Strip key={paper.kind} icon="description">
          {capitalize(PAPER_LABELS[paper.kind])} bị trả lại ngày {formatDayMonth(paper.statusDate)}
          {paper.note && ` vì ${midSentence(paper.note.replace(/\.$/, ''))}`}.{' '}
          {hasPage(ADMIN_MENU, '/admin/events/:id/prep') && (
            <Link to={`/admin/events/${event.id}/prep`} className="text-apc-blue underline">
              Mở Chuẩn bị
            </Link>
          )}
        </Strip>
      ))}
    </div>
  )
}

function Strip({ icon, red = false, action, children }: { icon: string; red?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={`mb-3 flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl py-1.5 pl-4 pr-2 max-sm:mb-0 max-sm:gap-x-2.5 max-sm:rounded-none max-sm:pl-3 ${red ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-apc-gold-pale'}`}>
      <Icon name={icon} className={`text-[24px] ${red ? '' : 'text-[#8A5B00]'}`} />
      <p className="min-w-0 flex-1 basis-[200px] py-1 font-bold max-sm:basis-[150px] max-sm:text-[15px] max-sm:leading-snug [overflow-wrap:anywhere]">{children}</p>
      {action}
    </div>
  )
}

const pencil = 'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-apc-blue hover:bg-apc-blue-pale'

type InfoRowProps = { icon: string; onEdit?: (() => void) | undefined; editLabel: string; /** vừa đóng ô sửa: trả tiêu điểm về bút chì */ back?: boolean; children: ReactNode }

function InfoRow({ icon, onEdit, editLabel, back = false, children }: InfoRowProps) {
  return (
    <li className="flex min-h-11 items-center gap-3">
      <Icon name={icon} className="text-[23px] text-apc-blue" />
      <span className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]">{children}</span>
      {onEdit && (
        <button type="button" autoFocus={back} aria-label={editLabel} title={editLabel} className={pencil} onClick={onEdit}>
          <Icon name="edit" className="text-[19px]" />
        </button>
      )}
    </li>
  )
}

type InlineFieldProps = {
  icon: string
  label: string
  /** tên trường của API, để lấy đúng lỗi 422 */
  field: string
  value: string
  type?: 'text' | 'number'
  /** chữ mờ trong ô khi để trống */
  blank?: string
  editable: boolean
  save: (value: string) => Promise<void>
  onReload: () => void
  children: ReactNode
}

/** Một dòng sửa ngay tại chỗ: bấm bút chì thì thành ô nhập với Lưu và Quay lại. */
function InlineField({ icon, label, field, value, type = 'text', blank, editable, save, onReload, children }: InlineFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [opened, setOpened] = useState(false)
  if (draft === null) {
    return (
      <InfoRow icon={icon} back={opened} onEdit={editable ? () => (setDraft(value), setOpened(true)) : undefined} editLabel={`Sửa ${label.toLowerCase()}`}>
        {children}
      </InfoRow>
    )
  }
  return (
    <li className="col-span-full py-1.5">
      <InlineForm name={field} dirty={draft.trim() !== value} onSave={() => save(draft.trim())} onClose={() => setDraft(null)} onReload={onReload}>
        {(invalid) => (
          <label className="grid gap-1.5 font-extrabold">
            {label}
            <input
              autoFocus
              type={type}
              name={field}
              {...(type === 'number' ? { min: 1, inputMode: 'numeric' as const } : { maxLength: 200 })}
              placeholder={blank}
              className={inputClass}
              aria-invalid={invalid}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
        )}
      </InlineForm>
    </li>
  )
}

type InlineFormProps = { name: string; dirty: boolean; onSave: () => Promise<void>; onClose: () => void; onReload: () => void; children: (invalid: boolean) => ReactNode; note?: string }

function InlineForm({ name, dirty, onSave, onClose, onReload, children, note }: InlineFormProps) {
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  useUnsaved(dirty && !pending)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    // Ô số gõ dở ("1e", "1.5", "0") thì trình duyệt trả giá trị trống, gửi đi sẽ thành không giới hạn.
    if (event.currentTarget.querySelector('input:invalid')) return errors.reject({ [name]: ['Bạn điền số nguyên từ 1 trở lên giúp tụi mình nhé.'] })
    if (!dirty) return onClose()
    setPending(true)
    try {
      await onSave()
      onClose()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <form {...errors.form} noValidate onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && !event.nativeEvent.isComposing && !pending && onClose()}>
      {children(!!errors.fields[name])}
      <FieldError messages={errors.fields[name]} />
      {!errors.fields[name] && (
        <div className="mt-2">
          <FormAlert
            errors={errors}
            onReload={() => {
              errors.reset()
              onReload()
            }}
          />
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="blue" disabled={pending || errors.stale}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang lưu…' : 'Lưu'}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Quay lại
        </Button>
        {note && <p className="text-[14.5px] text-muted sm:ml-auto">{note}</p>}
      </div>
    </form>
  )
}

function Description({ event, editable, save, onReload }: { event: AdminEventDetail; editable: boolean; save: (description: string) => Promise<void>; onReload: () => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [opened, setOpened] = useState(false)
  if (draft === null) {
    return (
      <section>
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold">Kể vài câu</h2>
          {editable && (
            <button type="button" autoFocus={opened} aria-label="Sửa phần giới thiệu" title="Sửa phần giới thiệu" className={pencil} onClick={() => (setDraft(event.description), setOpened(true))}>
              <Icon name="edit" className="text-[19px]" />
            </button>
          )}
        </div>
        <p className="max-w-[80ch] whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{event.description}</p>
      </section>
    )
  }
  return (
    <InlineForm
      name="description"
      dirty={draft !== event.description}
      onSave={() => save(draft)}
      onClose={() => setDraft(null)}
      onReload={onReload}
      note={event.status === 'PUBLISHED' ? 'Sau khi lưu, trang bên ngoài cập nhật ngay' : 'Khách thấy phần này khi bạn công bố'}
    >
      {(invalid) => (
        <label className="grid gap-1.5 font-extrabold">
          Kể vài câu
          <textarea autoFocus rows={5} name="description" maxLength={20000} className={`${inputClass} font-normal`} aria-invalid={invalid} value={draft} onChange={(change) => setDraft(change.target.value)} />
        </label>
      )}
    </InlineForm>
  )
}

type RulesDialogProps = { current: { originalName: string } | null; onSave: (fileId: string | null) => Promise<void>; onClose: () => void; onReload: () => void }

function RulesDialog({ current, onSave, onClose, onReload }: RulesDialogProps) {
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  async function run(fileId: string | null) {
    setPending(true)
    errors.reset()
    try {
      await onSave(fileId)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được thể lệ, bạn thử lại nhé.')
      setPending(false)
    }
  }
  return (
    <AdminModal small title="Thể lệ cuộc thi" onClose={onClose}>
      <div className="grid gap-3 px-1 pb-4 sm:px-2">
        <FormAlert
          errors={errors}
          onReload={() => {
            errors.reset()
            onReload()
          }}
        />
        {current && (
          <p>
            Đang dùng <b className="[overflow-wrap:anywhere]">{current.originalName}</b>
          </p>
        )}
        <FileUpload purpose="EVENT_RULES" label={current ? 'Thả tệp PDF mới vào đây' : 'Thả tệp PDF vào đây'} disabled={pending} onUploaded={(id) => void run(id)} />
        <p className="text-[14.5px] text-muted">Sau khi bạn tải lên, thể lệ sẽ hiện ngay ở trang cuộc thi.</p>
      </div>
      <div className="admin-actions">
        {current && (
          <Button type="button" variant="danger" disabled={pending} onClick={() => void run(null)}>
            Gỡ thể lệ
          </Button>
        )}
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}
