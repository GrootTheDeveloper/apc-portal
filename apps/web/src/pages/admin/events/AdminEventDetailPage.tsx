import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { type RecordAction, RecordBar, RecordFrame, RecordRow, RecordSection } from '../../../components/Record'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDate, formatDateTime, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { EVENT_TYPES } from '../../events/types'
import {
  ADMIN_EVENT_STATUS_LABELS,
  AUDIENCE_LABELS,
  type AdminEvent,
  type EventAudience,
} from './types'
import { affectsRegisteredUsers, validateEventForm } from './eventForm'

const AUDIENCE_OPTIONS: EventAudience[] = ['PUBLIC', 'CLUB', 'DEPARTMENT']

type AboutData = {
  departments: { id: string; name: string }[]
}

/** Thông báo lỗi của một ô nhập, hiện ngay dưới ô đó (màu đỏ khớp aria-invalid của inputClass). */
function InlineError({ message }: { message: string | undefined }) {
  if (!message) return null
  return (
    <span role="alert" className="font-body text-[15px] font-bold text-apc-red">
      {message}
    </span>
  )
}

/**
 * PAGE-ADM-EVT-03 — trang hồ sơ sự kiện (E4, FLOW-15): xem, sửa, công bố, hủy và lưu trữ.
 *
 * Luồng chỉnh sửa (form trong modal): chỉ DRAFT và PUBLISHED sửa được (API 409 các trạng thái khác — BR-16). Khi sự
 * kiện đang có người đăng ký, đổi thời gian diễn ra, sức chứa hay đối tượng phải qua hộp xác nhận kèm số
 * người bị ảnh hưởng (FLOW-15 nhánh thay thế). Các bước chuyển trạng thái — Công bố (DRAFT → PUBLISHED),
 * Hủy bắt buộc lý do (PUBLISHED → CANCELLED, EVT-09), Lưu trữ (CANCELLED/ENDED → ARCHIVED) — đều qua
 * hộp xác nhận ConfirmDialog; 409 do người khác vừa sửa thì hộp hiện nút "Tải lại" (STATE-09).
 * Ảnh bìa upload qua module tệp D2 (FileUpload); API nhận coverImageUrl dạng "/api/public/files/<id>".
 */
export function AdminEventDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  // Sai id hoặc sự kiện ngoài phạm vi ban đều 404 (docs/02 mục 12) — AsyncState tự hiện màn "không tìm thấy".
  const { data: event, loading, error, reload } = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)

  const [editing, setEditing] = useState(false)
  const [action, setAction] = useState<'publish' | 'cancel' | 'archive' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Số đăng ký còn hiệu lực, luôn đọc từ dữ liệu mới nhất sau mỗi lần reload (FLOW-15).
  const registeredCount = event?.registeredCount ?? 0
  const editable = event?.status === 'DRAFT' || event?.status === 'PUBLISHED'

  const ACTION_DIALOG = {
    publish: { title: 'Công bố sự kiện?', confirmLabel: 'Công bố', notice: 'Đã công bố sự kiện.' },
    cancel: {
      title: 'Hủy sự kiện?',
      confirmLabel: 'Hủy sự kiện',
      notice: 'Đã hủy sự kiện. Đăng ký được giữ nguyên và hệ thống đã gửi email báo hủy.',
    },
    archive: {
      title: 'Lưu trữ sự kiện?',
      confirmLabel: 'Lưu trữ',
      notice: 'Đã lưu trữ sự kiện. Sự kiện bị gỡ khỏi trang công khai.',
    },
  }

  function startEditing() {
    setNotice(null)
    setEditing(true)
  }

  const actions: RecordAction[] = event
    ? [
        ...(editable ? [{ group: 'Nội dung', label: 'Chỉnh sửa', icon: 'edit', onClick: startEditing }] : []),
        { group: 'Nội dung', label: 'Xem trước', icon: 'visibility', to: `/admin/events/${event.id}/preview` },
        // Công bố (DRAFT → PUBLISHED): FLOW-15 bước 5 — quản lý ban chỉ công bố sự kiện nội bộ ban.
        ...(event.status === 'DRAFT' && (isBoard || event.audience === 'DEPARTMENT')
          ? [{ group: 'Trạng thái', label: 'Công bố', icon: 'campaign', onClick: () => setAction('publish') }]
          : []),
        ...(event.status === 'PUBLISHED' ? [{ group: 'Trạng thái', label: 'Hủy sự kiện', icon: 'event_busy', danger: true, onClick: () => setAction('cancel') }] : []),
        // Lưu trữ chỉ từ CANCELLED hoặc ENDED (docs/01 §9.2, BR-16); ENDED do tác vụ event-end chuyển.
        ...(event.status === 'CANCELLED' || event.status === 'ENDED'
          ? [{ group: 'Trạng thái', label: 'Lưu trữ', icon: 'archive', onClick: () => setAction('archive') }]
          : []),
      ]
    : []

  return (
    <main>
      {notice && (
        <p role="status" className="admin-note">
          {notice}
        </p>
      )}

      <AsyncState loading={loading} error={error} empty={!event} emptyText="Không tìm thấy sự kiện." onRetry={reload}>
        {event && (
          <>
            <RecordBar actions={actions} />
            <RecordFrame
              side={
                <>
                  <div className="record-group">
                    {editable && (
                      <div className="flex justify-end">
                        <button type="button" className="admin-icon bg-soft" aria-label="Chỉnh sửa" title="Chỉnh sửa" onClick={startEditing}>
                          <Icon name="edit" className="text-[20px]" />
                        </button>
                      </div>
                    )}
                    {event.coverImageUrl && <img src={event.coverImageUrl} alt="" className="my-2 aspect-video w-full rounded-md object-cover" />}
                    <h1 className="text-center text-[18px] font-bold [overflow-wrap:anywhere]">{event.title}</h1>
                    <p className="mt-1 text-center">
                      <span className={`admin-badge ${ADMIN_EVENT_STATUS_LABELS[event.status].className}`}>{ADMIN_EVENT_STATUS_LABELS[event.status].label}</span>
                    </p>
                  </div>
                  <dl className="record-group">
                    <RecordRow label="Bắt đầu">{formatDateTime(event.startAt)}</RecordRow>
                    <RecordRow label="Kết thúc">{formatDateTime(event.endAt)}</RecordRow>
                    <RecordRow label="Địa điểm">{event.location ?? (event.onlineUrl ? 'Trực tuyến' : null)}</RecordRow>
                  </dl>
                  <dl className="record-group">
                    <RecordRow label="Loại sự kiện">{event.eventType}</RecordRow>
                    <RecordRow label="Đối tượng">{AUDIENCE_LABELS[event.audience]}</RecordRow>
                    <RecordRow label="Khách ngoài">{event.allowGuestRegistration ? 'Được đăng ký' : 'Không nhận'}</RecordRow>
                  </dl>
                  <dl className="record-group">
                    <RecordRow label="Ban quản lý">{event.department?.name ?? 'Toàn CLB'}</RecordRow>
                    <RecordRow label="Đầu mối liên hệ">{event.contactPoint}</RecordRow>
                  </dl>
                  <dl className="record-group">
                    <RecordRow label="Đường dẫn">/events/{event.slug}</RecordRow>
                    <RecordRow label="Người tạo">
                      {event.createdBy.fullName}, {formatDate(event.createdAt)}
                    </RecordRow>
                    <RecordRow label="Cập nhật">{formatDateTime(event.updatedAt)}</RecordRow>
                  </dl>
                </>
              }
            >
              <RecordSection icon="how_to_reg" title="Đăng ký">
                <dl>
                  <RecordRow label="Đã đăng ký" action={<Link to={`/admin/events/${event.id}/registrations`}>Xem danh sách</Link>}>
                    <b className="text-[18px] text-apc-blue">{event.registeredCount}</b>
                    <span className="text-muted">{event.capacity === null ? ' · không giới hạn' : ` / ${event.capacity} chỗ`}</span>
                  </RecordRow>
                  {event.registrationOpensAt || event.registrationClosesAt ? (
                    <>
                      <RecordRow label="Mở đăng ký">{event.registrationOpensAt && formatDateTime(event.registrationOpensAt)}</RecordRow>
                      <RecordRow label="Đóng đăng ký">{event.registrationClosesAt && formatDateTime(event.registrationClosesAt)}</RecordRow>
                    </>
                  ) : (
                    <RecordRow label="Thời gian nhận" empty="Không nhận đăng ký qua hệ thống" />
                  )}
                  <RecordRow label="Điểm danh" action={<Link to={`/admin/events/${event.id}/attendance`}>Mở điểm danh</Link>} empty="Chưa chốt">
                    {event.attendanceFinalizedAt && `Đã chốt ${formatDateTime(event.attendanceFinalizedAt)}`}
                  </RecordRow>
                </dl>
              </RecordSection>
              {(event.status === 'CANCELLED' || !editable) && (
                <RecordSection icon="info" title="Tình trạng">
                  {event.status === 'CANCELLED' && <p className="py-1 font-bold text-apc-red">Lý do hủy: {event.cancelReason ?? '—'}</p>}
                  <p className="py-1 text-muted">
                    Sự kiện đã {ADMIN_EVENT_STATUS_LABELS[event.status].label.toLowerCase().replace(/^đã /, '')} nên không sửa được nữa.
                  </p>
                </RecordSection>
              )}
              <RecordSection icon="notes" title="Mô tả">
                <div className="flex max-w-[90ch] flex-col gap-3 py-1">
                  {event.description.split('\n\n').map((paragraph, index) => (
                    <p key={index} className="whitespace-pre-line [overflow-wrap:anywhere]">{paragraph}</p>
                  ))}
                </div>
              </RecordSection>
            </RecordFrame>

            {editing && (
              <AdminModal title="Sửa sự kiện" onClose={() => setEditing(false)}>
                <EventEditForm
                  // Đổi key theo updatedAt để form nạp lại dữ liệu mới sau khi lưu hoặc "Tải lại".
                  key={event.updatedAt}
                  event={event}
                  registeredCount={registeredCount}
                  onClose={() => setEditing(false)}
                  onSaved={() => {
                    setEditing(false)
                    setNotice('Đã lưu các thay đổi.')
                    reload()
                  }}
                />
              </AdminModal>
            )}

            {/* Một hộp xác nhận chung cho ba bước chuyển trạng thái; hủy là bước duy nhất bắt buộc lý do (EVT-09). */}
            {action !== null && (
              <ConfirmDialog
                open
                title={ACTION_DIALOG[action].title}
                confirmLabel={ACTION_DIALOG[action].confirmLabel}
                danger={action === 'cancel'}
                reason={action === 'cancel' ? 'required' : 'none'}
                description={
                  action === 'publish' ? (
                    <>
                      Sự kiện <b>{event.title}</b> sẽ chuyển sang <b>Đang công bố</b>, hiển thị ở trang công khai với
                      đối tượng <b>{AUDIENCE_LABELS[event.audience]}</b>.
                    </>
                  ) : action === 'cancel' ? (
                    <>
                      Sự kiện <b>{event.title}</b> sẽ chuyển sang trạng thái <b>Đã hủy</b> và không nhận thêm đăng ký.
                      {registeredCount > 0 && (
                        <> {registeredCount} đăng ký còn hiệu lực sẽ được giữ nguyên và nhận email báo hủy.</>
                      )}{' '}
                      Lý do hủy sẽ hiển thị trên trang sự kiện công khai.
                    </>
                  ) : (
                    <>
                      Sự kiện <b>{event.title}</b> sẽ chuyển sang <b>Lưu trữ</b> và bị gỡ khỏi trang công khai; dữ liệu
                      đăng ký vẫn được giữ nguyên.
                    </>
                  )
                }
                onConfirm={async (values) => {
                  if (action === 'publish') {
                    await api(`/admin/events/${event.id}/publish`, { method: 'POST' })
                  } else if (action === 'cancel') {
                    await api(`/admin/events/${event.id}/cancel`, { method: 'POST', body: { reason: values.reason } })
                  } else {
                    await api(`/admin/events/${event.id}/archive`, { method: 'POST' })
                  }
                  setAction(null)
                  setNotice(ACTION_DIALOG[action].notice)
                  reload()
                }}
                onClose={() => setAction(null)}
                onReload={reload}
              />
            )}
          </>
        )}
      </AsyncState>
    </main>
  )
}

/** Form sửa nội dung sự kiện: các trường của PATCH /admin/events/:id (trạng thái không sửa được). */
function EventEditForm({
  event,
  registeredCount,
  onClose,
  onSaved,
}: {
  event: AdminEvent
  registeredCount: number
  onClose: () => void
  onSaved: () => void
}) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')

  // Ban người dùng đang quản lý, đọc từ vai trò hiệu lực của phiên (khớp managedDepartmentIds của API).
  const managedDepartmentIds = (user?.roles ?? []).flatMap((grant) =>
    grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId !== null ? [grant.departmentId] : [],
  )

  const { data: aboutData, loading: loadingAbout, error: errorAbout, reload: reloadAbout } = useApi<AboutData>('/public/about')
  const departments = aboutData?.departments ?? []
  const selectableDepartments = isBoard ? departments : departments.filter((d) => managedDepartmentIds.includes(d.id))

  const [title, setTitle] = useState(event.title)
  const [description, setDescription] = useState(event.description)
  // Ảnh bìa dạng "/api/public/files/<id>" — giữ ảnh hiện có, FileUpload trả id khi thay ảnh mới (D2).
  const [coverImageUrl, setCoverImageUrl] = useState(event.coverImageUrl ?? '')
  const [eventType, setEventType] = useState<string>(event.eventType)
  // Đối tượng chỉ BOARD được đổi (kể từ DEPARTMENT sang CLUB/PUBLIC là hành vi công bố — docs/02 §8.3).
  const [audience, setAudience] = useState<EventAudience>(event.audience)
  const [departmentId, setDepartmentId] = useState(event.departmentId ?? '')
  /** Quản lý ban chỉ có đúng một ban: gán sẵn và khóa ô chọn; nhiều ban thì tự chọn trong số đó. */
  const departmentLocked = !isBoard && managedDepartmentIds.length === 1
  const departmentValue = departmentLocked ? managedDepartmentIds[0] : departmentId
  const [startAt, setStartAt] = useState(toVnDatetimeInput(event.startAt))
  const [endAt, setEndAt] = useState(toVnDatetimeInput(event.endAt))
  const [location, setLocation] = useState(event.location ?? '')
  const [onlineUrl, setOnlineUrl] = useState(event.onlineUrl ?? '')
  const [contactPoint, setContactPoint] = useState(event.contactPoint ?? '')
  const [registrationOpensAt, setRegistrationOpensAt] = useState(toVnDatetimeInput(event.registrationOpensAt))
  const [registrationClosesAt, setRegistrationClosesAt] = useState(toVnDatetimeInput(event.registrationClosesAt))
  const [capacity, setCapacity] = useState(event.capacity === null ? '' : String(event.capacity))
  const [allowGuestRegistration, setAllowGuestRegistration] = useState(event.allowGuestRegistration)

  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false)

  const errors = validateEventForm(
    {
      title,
      description,
      audience,
      startAt,
      endAt,
      registrationOpensAt,
      registrationClosesAt,
      capacity,
      departmentId: departmentValue,
    },
    {
      registeredCount,
      requireDepartment: !isBoard,
      requireDepartmentMessage: 'Bạn không quản lý ban nào nên không sửa được sự kiện.',
    },
  )
  const hasErrors = Object.keys(errors).length > 0

  // FLOW-15 nhánh thay thế: đã có người đăng ký mà đổi thời gian, sức chứa hay đối tượng thì phải xác nhận.
  const needsUpdateConfirm = registeredCount > 0 && affectsRegisteredUsers(event, { startAt, endAt, capacity, audience })

  function handleAudienceChange(value: EventAudience) {
    setAudience(value)
    // EVT-02: chỉ sự kiện Công khai mới được cho phép khách đăng ký.
    if (value !== 'PUBLIC') setAllowGuestRegistration(false)
  }

  /** PATCH sự kiện; lỗi văng ra để ConfirmDialog tự hiện trong hộp, còn nút Chỉnh sửa thì bắt ở caller. */
  async function doUpdate() {
    setSubmitting(true)
    setErrorMessage(null)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        eventType,
        // Quản lý ban không gửi audience: PATCH gửi CLUB/PUBLIC (kể cả không đổi) bị chặn 403.
        ...(isBoard ? { audience } : {}),
        coverImageUrl: coverImageUrl.trim() || null,
        departmentId: departmentValue || null,
        startAt: fromVnDatetimeInput(startAt),
        endAt: fromVnDatetimeInput(endAt),
        location: location.trim() || null,
        onlineUrl: onlineUrl.trim() || null,
        contactPoint: contactPoint.trim() || null,
        registrationOpensAt: registrationOpensAt ? fromVnDatetimeInput(registrationOpensAt) : null,
        registrationClosesAt: registrationClosesAt ? fromVnDatetimeInput(registrationClosesAt) : null,
        capacity: capacity.trim() ? Number(capacity) : null,
        allowGuestRegistration,
      }
      await api(`/admin/events/${event.id}`, { method: 'PATCH', body: payload })
      onSaved()
    } finally {
      setSubmitting(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (hasErrors) {
      setErrorMessage('Vui lòng kiểm tra lại các ô được đánh dấu.')
      return
    }
    setErrorMessage(null)
    if (needsUpdateConfirm) {
      setConfirmUpdateOpen(true)
      return
    }
    doUpdate().catch((caught: unknown) =>
      setErrorMessage(caught instanceof ApiError ? caught.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.'),
    )
  }

  return (
    <>
      <h1 className="sr-only">Sửa sự kiện {event.title}</h1>

      {errorMessage && (
        <div role="alert" className="admin-note admin-note-red">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <AdminPanel>
          <h2 className="admin-h2">Nội dung sự kiện</h2>
          <div className="admin-body admin-form">
            <label className={`${labelClass} admin-wide`}>
              Tiêu đề *
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
                aria-invalid={!!errors.title}
              />
              <InlineError message={errors.title} />
            </label>
            <label className={`${labelClass} admin-wide`}>
              Mô tả *
              <textarea
                required
                rows={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
                aria-invalid={!!errors.description}
              />
              <InlineError message={errors.description} />
            </label>
            <label className={labelClass}>
              Loại sự kiện *
              <select className={inputClass} value={eventType} onChange={(e) => setEventType(e.target.value)}>
                {/* eventType lưu tự do trong database: giữ giá trị cũ nếu không nằm trong danh sách. */}
                {!(EVENT_TYPES as readonly string[]).includes(eventType) && (
                  <option value={eventType}>{eventType}</option>
                )}
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Đối tượng{isBoard ? ' *' : ' (chỉ Ban Chủ nhiệm được đổi)'}
              <select
                className={inputClass}
                value={audience}
                onChange={(e) => handleAudienceChange(e.target.value as EventAudience)}
                disabled={!isBoard}
              >
                {AUDIENCE_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {AUDIENCE_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
            {/* Ảnh bìa upload qua D2; API nhận coverImageUrl dạng "/api/public/files/<id>". */}
            <div className="admin-wide">
              <p className={labelClass}>Ảnh bìa</p>
              {coverImageUrl && (
                <img src={coverImageUrl} alt="Ảnh bìa hiện tại" className="mt-2 max-h-40 w-auto rounded-md object-contain" />
              )}
              <div className="mt-2">
                <FileUpload
                  purpose="CONTENT_IMAGE"
                  label={coverImageUrl ? 'Thay ảnh bìa khác' : 'Chọn ảnh bìa'}
                  onUploaded={(id) => setCoverImageUrl(`/api/public/files/${id}`)}
                />
              </div>
            </div>
          </div>
        </AdminPanel>

        <AdminPanel>
          <h2 className="admin-h2">Thời gian và địa điểm</h2>
          <div className="admin-body admin-form">
            <label className={labelClass}>
              Bắt đầu *
              <input
                type="datetime-local"
                required
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className={inputClass}
                aria-invalid={!!errors.startAt}
              />
              <InlineError message={errors.startAt} />
            </label>
            <label className={labelClass}>
              Kết thúc *
              <input
                type="datetime-local"
                required
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
                className={inputClass}
                aria-invalid={!!errors.endAt}
              />
              <InlineError message={errors.endAt} />
            </label>
            <label className={labelClass}>
              Địa điểm
              <input
                type="text"
                maxLength={200}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Link trực tuyến
              <input
                type="url"
                maxLength={2000}
                value={onlineUrl}
                onChange={(e) => setOnlineUrl(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Đầu mối liên hệ
              <input
                type="text"
                maxLength={200}
                value={contactPoint}
                onChange={(e) => setContactPoint(e.target.value)}
                className={inputClass}
              />
            </label>
            <AsyncState loading={loadingAbout} error={errorAbout} empty={false} onRetry={reloadAbout}>
              <label className={labelClass}>
                Ban quản lý sự kiện{!isBoard && ' *'}
                <select
                  className={inputClass}
                  value={departmentValue}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  disabled={departmentLocked}
                  aria-invalid={!!errors.departmentId}
                >
                  {departmentLocked && !selectableDepartments.some((d) => d.id === departmentValue) && (
                    <option value={departmentValue}>{loadingAbout ? 'Đang tải…' : 'Ban của bạn'}</option>
                  )}
                  {isBoard && (
                    <option value="" disabled={audience === 'DEPARTMENT'}>
                      Toàn CLB (không thuộc ban — chỉ Ban Chủ nhiệm xem được)
                    </option>
                  )}
                  {selectableDepartments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
                <InlineError message={errors.departmentId} />
                {departmentLocked && (
                  <span className="font-body text-[15px] text-muted">
                    Đã gán sẵn theo ban bạn đang quản lý.
                  </span>
                )}
              </label>
            </AsyncState>
          </div>
        </AdminPanel>

        <AdminPanel>
          <h2 className="admin-h2">Cửa sổ đăng ký</h2>
          <div className="admin-body admin-form">
            <label className={labelClass}>
              Mở đăng ký
              <input
                type="datetime-local"
                value={registrationOpensAt}
                onChange={(e) => setRegistrationOpensAt(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Đóng đăng ký
              <input
                type="datetime-local"
                value={registrationClosesAt}
                onChange={(e) => setRegistrationClosesAt(e.target.value)}
                className={inputClass}
                aria-invalid={!!errors.registrationClosesAt}
              />
              <InlineError message={errors.registrationClosesAt} />
            </label>
            <p className="admin-wide text-muted">Bỏ trống nếu sự kiện không nhận đăng ký qua hệ thống.</p>
            <label className={labelClass}>
              Sức chứa
              <input
                type="number"
                min={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="Bỏ trống nếu không giới hạn"
                className={inputClass}
                aria-invalid={!!errors.capacity}
              />
              <InlineError message={errors.capacity} />
              <span className="font-body text-[15px] text-muted">
                Hiện có {registeredCount} đăng ký — sức chứa mới không được nhỏ hơn số này.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 md:pt-6">
              <input
                type="checkbox"
                disabled={audience !== 'PUBLIC'}
                checked={allowGuestRegistration}
                onChange={(e) => setAllowGuestRegistration(e.target.checked)}
                className="mt-1 h-4 w-4 accent-ink"
              />
              <span>
                <b>Cho phép khách đăng ký</b>
                <span className="block text-[14px] text-muted">
                  Chỉ áp dụng cho sự kiện Công khai; nội bộ ban hay toàn CLB thì chỉ thành viên đăng ký.
                </span>
              </span>
            </label>
          </div>
        </AdminPanel>

        <div className="admin-actions mt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Đóng, không lưu
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>

      {/* FLOW-15: nêu rõ số người bị ảnh hưởng; xác nhận thì mới gửi PATCH. */}
      <ConfirmDialog
        open={confirmUpdateOpen}
        title="Xác nhận thay đổi?"
        description={
          <>
            Sự kiện đang có <b>{registeredCount}</b> đăng ký còn hiệu lực. Bạn đang đổi{' '}
            <b>thời gian diễn ra, sức chứa hoặc đối tượng</b> — thay đổi sẽ áp dụng cho toàn bộ số người này.
            {/* Backend hotfix #44: hạ độ hiển thị từ Công khai xuống mức giới hạn làm mất hiệu lực đăng ký
                của khách và hệ thống gửi email báo hủy cho họ. */}
            {event.audience === 'PUBLIC' && audience !== 'PUBLIC' && (
              <p className="mt-3 font-bold text-apc-red">
                Lưu ý: hạ độ hiển thị từ <b>Công khai</b> xuống mức giới hạn sẽ khiến hệ thống gửi email báo hủy
                cho các đăng ký hiện có.
              </p>
            )}
          </>
        }
        confirmLabel="Xác nhận và lưu"
        reason="none"
        onConfirm={async () => {
          await doUpdate()
          setConfirmUpdateOpen(false)
        }}
        onClose={() => setConfirmUpdateOpen(false)}
      />
    </>
  )
}
