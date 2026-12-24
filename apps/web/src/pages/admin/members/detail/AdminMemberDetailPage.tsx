import { type FormEvent, type ReactNode, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { type RecordAction, RecordBar, RecordHead, RecordSection, RecordTimeline } from '../../../../components/Record'
import { PageTitle } from '../../../../components/Seo'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatCode, formatDate, formatDateTime, formatDayMonth, formatTime } from '../../../../lib/format'
import { uploadedImage } from '../../../../lib/image'
import { capitalize } from '../../../../lib/when'
import { departmentLabel, shortName } from '../../../portal/feed/text'
import { phoneText } from '../../../portal/members/types'
import { givenName } from '../../accounts/accountTypes'
import { AccountAction } from '../../accounts/shared'
import { actorLabel, type AuditLogItem, RESULT_LABEL, vnDay, vnDayRange } from '../../audit-logs/types'
import { MemberEditForm } from '../MemberEditForm'
import { ATTENDANCE_STATUS_LABEL, type AttendanceStatus, MEMBER_STATUS_LABEL, type MemberDetail, memberNotes, type MemberStatus } from '../members.types'
import { reasonText, STATUS_ACTION_LABEL, timelineText } from './memberText'
import { ExpelDialog, ExtendDialog, GraduateDialog, LeaveDialog, PauseDialog } from './StatusDialogs'

const MEMBER_STATUS_BADGE: Record<MemberStatus, string> = { ACTIVE: 'member-active', PAUSED: '', LEFT: '', ALUMNI: '' }
const ATTENDANCE_BADGE: Record<AttendanceStatus, string> = { PRESENT: 'admin-badge-blue', EXCUSED: 'admin-badge-blue', ABSENT: 'admin-badge-red', NOT_MARKED: '' }
const CERTIFICATE_LABEL: Record<MemberDetail['certificates'][number]['kind'], string> = { ATTENDANCE: 'Giấy xác nhận có mặt', CONTEST: 'Giấy chứng nhận cuộc thi', TENURE: 'Giấy xác nhận thành viên', PRAISE: 'Giấy khen' }
const STATUS_DIALOGS = { PAUSE: PauseDialog, EXTEND: ExtendDialog, GRADUATE: GraduateDialog, LEAVE: LeaveDialog, EXPEL: ExpelDialog }

type Registration = MemberDetail['activity']['eventRegistrations'][number]
type Dialog = 'edit' | 'password' | 'follow-up' | 'RESUME' | keyof typeof STATUS_DIALOGS | { cancel: MemberDetail['status']['scheduled'][number] }

/** Tab Nhật ký: 30 ngày gần nhất của đúng người này; xa hơn thì tra ở trang Nhật ký. */
function MemberLogs({ id }: { id: string }) {
  const [range] = useState(() => vnDayRange(vnDay(-29), vnDay(0)))
  const logs = useApi<Page<AuditLogItem>>(`/admin/audit-logs?${new URLSearchParams({ ...range, targetId: id, pageSize: '50' })}`)
  const days = [...new Set(logs.data?.items.map((log) => formatDate(log.createdAt)))].map((day) => ({
    day,
    items: (logs.data?.items ?? [])
      .filter((log) => formatDate(log.createdAt) === day)
      .map((log) => ({
        id: log.id,
        time: formatTime(log.createdAt),
        by: actorLabel(log),
        icon: log.result === 'SUCCESS' ? 'history' : 'error',
        node: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link className="min-w-0 font-bold text-apc-blue hover:underline [overflow-wrap:anywhere]" to={`/admin/audit-logs/${log.id}`}>
              {capitalize(log.summary)}
            </Link>
            <span className={`admin-badge ${log.result === 'SUCCESS' ? 'admin-badge-blue' : 'admin-badge-red'}`}>{RESULT_LABEL[log.result]}</span>
          </div>
        ),
      })),
  }))
  return (
    <RecordSection icon="history" title="Nhật ký 30 ngày gần nhất" action={<Link to="/admin/audit-logs">Mở trang Nhật ký</Link>}>
      <AsyncState loading={logs.loading} error={logs.error} empty={!logs.data?.items.length} emptyText="Trong 30 ngày qua chưa có thay đổi nào." onRetry={logs.reload}>
        <RecordTimeline days={days} />
      </AsyncState>
    </RecordSection>
  )
}

/** `linked`: trưởng ban không mở được buổi của ban khác nên chỉ Ban Chủ nhiệm có link. */
function EventTable({ title, items, linked }: { title: string; items: Registration[]; linked: boolean }) {
  const [now] = useState(() => Date.now())
  if (items.length === 0) return null
  return (
    <section className="member-card">
      <h2>{title}</h2>
      <div className="admin-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Sự kiện</th>
              <th>Thời gian</th>
              <th>Địa điểm</th>
              <th>Điểm danh</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  {linked ? <Link to={`/admin/events/${item.event.id}`}>{item.event.title}</Link> : <b>{item.event.title}</b>}
                </td>
                <td className="whitespace-nowrap">{formatDateTime(item.event.startAt)}</td>
                <td>{item.event.location || 'Online'}</td>
                <td>
                  <span className={`admin-badge ${item.status === 'CANCELLED' ? '' : ATTENDANCE_BADGE[item.attendanceStatus]}`}>
                    {item.status === 'CANCELLED' ? 'Đã hủy chỗ' : item.attendanceStatus === 'NOT_MARKED' && Date.parse(item.event.startAt) > now ? 'Sắp diễn ra' : ATTENDANCE_STATUS_LABEL[item.attendanceStatus]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Certificates({ items }: { items: MemberDetail['certificates'] }) {
  return (
    <section className="member-card">
      <h2>Giấy của bạn ấy</h2>
      <ul className="member-rows">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={`/certificates/${item.code}`} className="block font-extrabold max-lg:flex max-lg:min-h-11 max-lg:items-center text-apc-blue hover:underline [overflow-wrap:anywhere]">
              {item.eventTitle ?? CERTIFICATE_LABEL[item.kind]}
            </Link>
            <span className="text-[15px] text-muted">{[item.eventTitle && CERTIFICATE_LABEL[item.kind], item.roleLabel, formatDate(item.issuedAt), `Mã ${formatCode(item.code)}`].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Ghi chú và lý do nghỉ, rời: chỉ Ban Chủ nhiệm đọc và viết. */
function BoardNotes({ detail, onReload }: { detail: MemberDetail; onReload: () => void }) {
  const toast = useToast()
  const errors = useFormErrors()
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  useUnsaved(text.trim() !== '' && !pending)
  const notes = [
    ...(detail.notes ?? []).map((note) => ({ ...note, at: note.createdAt })),
    ...(detail.reasons ?? []).map(({ id, action, reasonKind, note, createdAt, author }) => ({
      id,
      at: createdAt,
      author,
      text: `${[STATUS_ACTION_LABEL[action], reasonText(action, reasonKind)].filter(Boolean).join(', lý do: ')}.${note ? ` ${note}` : ''}`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  async function save(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    try {
      await api(`/admin/members/${detail.profile.id}/notes`, { body: { text } })
      setText('')
      toast('Đã lưu ghi chú')
      onReload()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được ghi chú. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="member-card">
      <h2>Ghi chú của Ban Chủ nhiệm</h2>
      <ul className="grid gap-2">
        {notes.map((note) => (
          <li key={note.id} className="rounded-[10px] bg-apc-gold-pale px-[13px] py-2.5">
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text}</p>
            <p className="text-[14.5px] text-[#6B4700]">
              {shortName(note.author)} ghi, {formatDayMonth(note.at)}
            </p>
          </li>
        ))}
      </ul>
      <form {...errors.form} onSubmit={save} noValidate className={`grid gap-2 ${notes.length > 0 ? 'mt-2.5' : ''}`}>
        <input name="text" aria-label="Thêm ghi chú" placeholder="Thêm ghi chú" autoComplete="off" maxLength={500} className={inputClass} value={text} onChange={(event) => setText(event.target.value)} aria-invalid={!!errors.fields.text} readOnly={pending} />
        <FieldError messages={errors.fields.text ?? (errors.message ? [errors.message] : undefined)} />
        {text.trim() !== '' && (
          <Button type="submit" variant="outline" className="justify-self-end" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Lưu ghi chú'}
          </Button>
        )}
      </form>
    </section>
  )
}

function Timeline({ items, inClub }: { items: MemberDetail['timeline']; inClub: boolean }) {
  return (
    <section className="member-card">
      <h2>Từ ngày đầu đến nay</h2>
      <ol className="member-path">
        {items.map((item, index) => {
          const { when, title, text } = timelineText(item)
          return (
            <li key={`${item.kind}-${when}`} aria-current={inClub && index === 0 ? 'date' : undefined}>
              <span>{when}</span>
              <div>
                <b>{title}</b>
                {text && <p className="text-[15px] text-muted">{text}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function FacePage({ detail: { profile, web } }: { detail: MemberDetail }) {
  const name = shortName(profile.fullName)
  return (
    <section className="member-card">
      <h2>Trang Gương mặt</h2>
      <div className="flex items-center gap-[13px]">
        <PersonAvatar name={profile.fullName} src={profile.avatarUrl} size={52} />
        <p className="min-w-0">
          <b className="block">{web ? 'Đang hiện trên web' : 'Chưa hiện trên web'}</b>
          <span className="text-[15px] text-muted">
            {web ? `${name} đã đồng ý từ ngày ${formatDate(web.since)}, chỉ bạn ấy tắt được.` : `Khi muốn hiện, ${name} tự bật ở trang của mình.`}
          </span>
        </p>
      </div>
      {web && (
        <Link to={web.code ? `/people/${web.code}` : '/people'} className="mt-2 inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-[3px]">
          Xem trang Gương mặt
        </Link>
      )}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children || <span className="font-normal text-muted">Chưa có</span>}</dd>
    </div>
  )
}

/** Đổi tình trạng đã hẹn ngày: tới ngày web tự chuyển, trước đó bỏ được. */
function Scheduled({ detail, canManage, onCancel }: { detail: MemberDetail; canManage: boolean; onCancel: (change: MemberDetail['status']['scheduled'][number]) => void }) {
  return detail.status.scheduled.map((change) => (
    <div key={change.id} className={`admin-note flex flex-wrap items-center justify-between gap-2 !mb-4 !rounded-xl !px-4 ${change.overdue ? 'admin-note-red' : ''}`}>
      <p className="min-w-0 flex-1 basis-60">
        Lịch hẹn: {STATUS_ACTION_LABEL[change.action]} từ ngày {formatDate(change.effectiveAt)}
        {change.returnAt && `, dự kiến quay lại ngày ${formatDate(change.returnAt)}`}.
        {change.overdue && ' Đã quá ngày mà web chưa chuyển được, thường là vì người nhận việc không còn nhận được nữa.'}
        {change.overdue && canManage && ' Bạn mở Thao tác và làm lại giúp nhé.'}
      </p>
      {canManage && (
        <Button variant="outline" onClick={() => onCancel(change)}>
          Bỏ lịch hẹn
        </Button>
      )}
    </div>
  ))
}

function MemberRecord({ detail, onReload }: { detail: MemberDetail; onReload: () => void }) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [searchParams] = useSearchParams()
  const toast = useToast()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const close = () => setDialog(null)
  const { profile, organization, status, certificates } = detail
  const { memberStatus } = organization
  // Không ai tự sửa hồ sơ, tình trạng của chính mình ở đây.
  const canManage = isBoard && user?.id !== profile.id
  const departmentsApi = useApi<{ id: string; name: string }[]>(canManage ? '/admin/accounts/departments' : null)
  const base = `/admin/members/${profile.id}`
  const name = shortName(profile.fullName)
  const inClub = memberStatus === 'ACTIVE' || memberStatus === 'PAUSED'
  const registrations = detail.activity.eventRegistrations
  const attended = registrations.filter((item) => item.status === 'REGISTERED' && item.attendanceStatus === 'PRESENT')
  const year = detail.timeline[0]
  const title = memberStatus === 'ACTIVE' ? ((year?.kind === 'YEAR' && year.title) || 'Thành viên') : null

  const tabs = [
    { key: '', label: 'Hồ sơ', icon: 'person' },
    { key: 'events', label: 'Buổi đã đi', icon: 'event', count: attended.length },
    ...(certificates.length > 0 ? [{ key: 'certificates', label: 'Giấy', icon: 'workspace_premium', count: certificates.length }] : []),
    ...(isBoard ? [{ key: 'logs', label: 'Nhật ký', icon: 'history' }] : []),
  ]
  const wanted = searchParams.get('tab') ?? ''
  const tab = tabs.some((item) => item.key === wanted) ? wanted : ''

  const action = (group: string, label: string, icon: string, open: Dialog, danger = false): RecordAction => ({ group, label, icon, danger, onClick: () => setDialog(open) })
  const moving = 'Tạm nghỉ hoặc rời'
  // Đang khóa thì mở khóa ở trang Tài khoản trước, mật khẩu mới mới dùng được.
  const password = ['INACTIVE', 'LOCKED'].includes(profile.accountStatus) ? [] : [action('Tài khoản', 'Cấp lại mật khẩu', 'key', 'password')]
  const merge: RecordAction = { group: 'Hồ sơ', label: 'Gộp với người khác', icon: 'merge', to: `${base}/merge` }
  const tenure = certificates.find(({ kind }) => kind === 'TENURE')
  const paper: RecordAction[] = tenure ? [{ group: 'Hồ sơ', label: 'Tải giấy xác nhận', icon: 'download', to: `/certificates/${tenure.code}` }] : []
  const actions: Record<MemberStatus, RecordAction[]> = {
    ACTIVE: [
      ...password,
      { group: 'Tài khoản', label: 'Giao vai', icon: 'swap_horiz', to: `${base}/account/roles` },
      merge,
      ...paper,
      action('Hồ sơ', 'Đánh dấu cần hỏi thăm', 'bookmark_add', 'follow-up'),
      action(moving, 'Chuyển tạm nghỉ', 'pause_circle', 'PAUSE'),
      action(moving, 'Ra trường', 'school', 'GRADUATE'),
      action(moving, 'Rời CLB', 'logout', 'LEAVE', true),
      action(moving, 'Xóa tư cách thành viên', 'person_off', 'EXPEL', true),
    ],
    PAUSED: [merge, action(moving, 'Tạm nghỉ thêm', 'pause_circle', 'EXTEND'), action(moving, 'Ra trường', 'school', 'GRADUATE'), action(moving, 'Rời CLB', 'logout', 'LEAVE', true)],
    ALUMNI: [...password, merge, ...paper],
    LEFT: [],
  }
  const StatusDialog = typeof dialog === 'string' && dialog in STATUS_DIALOGS ? STATUS_DIALOGS[dialog as keyof typeof STATUS_DIALOGS] : null
  const scheduled = typeof dialog === 'object' ? dialog?.cancel : undefined

  return (
    <>
      <PageTitle title={profile.fullName} />
      <RecordBar tabs={tabs.map(({ key, ...item }) => ({ ...item, to: key ? `${base}?tab=${key}` : base, active: key === tab }))} />
      <RecordHead
        boxed
        media={
          profile.avatarUrl ? (
            <img {...uploadedImage(profile.avatarUrl, '104px')} alt="" width={104} height={124} className="h-[124px] w-[104px] shrink-0 rounded-[14px] object-cover max-sm:h-[84px] max-sm:w-[72px]" />
          ) : (
            <PersonAvatar name={profile.fullName} size={84} />
          )
        }
        title={profile.fullName}
        sub={[organization.department ? departmentLabel(organization.department.name) : 'Chưa vào ban', title, profile.cohort, profile.className, profile.studentId && `MSSV ${profile.studentId}`].filter(Boolean).join(' · ')}
        badge={
          <>
            <span className={`admin-badge ${MEMBER_STATUS_BADGE[memberStatus]}`}>{MEMBER_STATUS_LABEL[memberStatus]}</span>
            {memberNotes({ memberStatus, accountStatus: profile.accountStatus })
              .filter((note) => note.className)
              .map((note) => (
                <span key={note.text} className={`admin-badge ${note.className}`}>
                  {note.text}
                </span>
              ))}
            {status.pause?.from && (
              <b>
                Từ ngày {formatDayMonth(status.pause.from)}
                {status.pause.returnAt && `, dự kiến quay lại ngày ${formatDayMonth(status.pause.returnAt)}`}.
              </b>
            )}
            {status.leftAt && <b>Từ ngày {formatDate(status.leftAt)}.</b>}
          </>
        }
        actions={canManage ? actions[memberStatus] : []}
      >
        {!profile.doNotContact && user?.id !== profile.id && <ZaloButton phone={profile.phoneNumber} text={`Chào ${givenName(profile.fullName)}, tụi mình là APC đây. `} />}
        {canManage && memberStatus === 'PAUSED' && (
          <Button onClick={() => setDialog('RESUME')}>
            <Icon name="play_arrow" className="text-[20px]" />
            Đã quay lại
          </Button>
        )}
        {canManage && memberStatus !== 'PAUSED' && (
          <Button variant="outline" onClick={() => setDialog('edit')}>
            <Icon name="edit" className="text-[20px]" />
            Sửa hồ sơ
          </Button>
        )}
      </RecordHead>

      <Scheduled detail={detail} canManage={canManage} onCancel={(cancel) => setDialog({ cancel })} />

      {tab === '' && (
        <div className="member-grid">
          <div>
            <section className="member-card">
              <h2>Liên hệ</h2>
              {profile.doNotContact && <p className="admin-note admin-note-gold">Bạn ấy không muốn CLB liên hệ nữa.</p>}
              <dl className="member-rows">
                <Row label="Số Zalo">{profile.phoneNumber && phoneText(profile.phoneNumber)}</Row>
                <Row label="Email">{profile.contactEmail ?? profile.email}</Row>
                <Row label="Khoa, ngành">{[profile.faculty, profile.major].filter(Boolean).join(', ')}</Row>
                {inClub && (
                  <Row label="Người kèm">
                    {profile.mentor ? shortName(profile.mentor.fullName) : !canManage && <span className="font-normal text-muted">Chưa có</span>}
                    {canManage && (
                      <>
                        {profile.mentor && ', '}
                        <button type="button" className="tap font-extrabold text-apc-blue underline underline-offset-[3px]" onClick={() => setDialog('edit')}>
                          {profile.mentor ? 'Thay đổi' : 'Chọn người kèm'}
                        </button>
                      </>
                    )}
                  </Row>
                )}
              </dl>
            </section>
            {isBoard && <BoardNotes detail={detail} onReload={onReload} />}
          </div>
          <div>
            <Timeline items={detail.timeline} inClub={inClub} />
            <FacePage detail={detail} />
          </div>
        </div>
      )}
      {tab === 'events' && (
        <div className="grid gap-4">
          {registrations.length === 0 && <p className="member-card text-muted">Bạn ấy chưa giữ chỗ buổi nào.</p>}
          <EventTable title="Buổi đã đi" items={attended} linked={isBoard} />
          <EventTable title="Các buổi khác đã giữ chỗ" items={registrations.filter((item) => !attended.includes(item))} linked={isBoard} />
        </div>
      )}
      {tab === 'certificates' && <Certificates items={certificates} />}
      {tab === 'logs' && (
        <div className="member-card record-main">
          <MemberLogs id={profile.id} />
        </div>
      )}

      {dialog === 'edit' && (
        <AdminModal narrow title={`Sửa hồ sơ ${profile.fullName}`} onClose={close}>
          <MemberEditForm
            detail={detail}
            departments={departmentsApi.data ?? []}
            onSaved={() => {
              close()
              toast(`Đã lưu hồ sơ ${profile.fullName}`)
              onReload()
            }}
            onReload={() => {
              close()
              onReload()
            }}
          />
        </AdminModal>
      )}
      <AccountAction
        // Cựu thành viên: API không trả email đăng nhập, nên lời nhắn nói "đăng nhập bằng email bạn vẫn dùng".
        target={dialog === 'password' ? { key: 'reset-password', account: { ...profile, email: profile.email ?? 'bạn vẫn dùng', department: organization.department } } : null}
        onClose={close}
        onChanged={onReload}
      />
      {StatusDialog && <StatusDialog detail={detail} onClose={close} onChanged={onReload} />}
      <ConfirmDialog
        open={dialog === 'RESUME'}
        title={`${name} đã quay lại?`}
        description="Từ hôm nay, các buổi lại được tính có mặt và vắng cho bạn ấy như mọi người."
        confirmLabel="Đã quay lại"
        reason="none"
        onConfirm={async () => {
          await api(`${base}/status`, { body: { action: 'RESUME', updatedAt: profile.updatedAt } })
          toast(`${name} đã quay lại`)
          onReload()
        }}
        onClose={close}
        onReload={onReload}
      />
      <ConfirmDialog
        open={dialog === 'follow-up'}
        title={`Đánh dấu cần hỏi thăm ${name}?`}
        description="Bạn ấy sẽ nằm trong danh sách cần hỏi thăm của Ban Chủ nhiệm, để có người nhắn hỏi thăm."
        confirmLabel="Đánh dấu"
        reason="optional"
        reasonLabel="Vì sao cần hỏi thăm"
        onConfirm={async ({ reason }) => {
          await api(`${base}/follow-ups`, { body: { reason } })
          toast(`Đã đánh dấu cần hỏi thăm ${name}`)
          onReload()
        }}
        onClose={close}
        onReload={onReload}
      />
      <ConfirmDialog
        open={!!scheduled}
        title="Bỏ lịch hẹn này?"
        description={scheduled && `${STATUS_ACTION_LABEL[scheduled.action]} từ ngày ${formatDate(scheduled.effectiveAt)} sẽ không diễn ra nữa. Tình trạng của ${name} giữ như hiện tại.`}
        confirmLabel="Bỏ lịch hẹn"
        cancelLabel="Giữ lại"
        reason="none"
        onConfirm={async () => {
          await api(`${base}/status/${scheduled!.id}/cancel`, { method: 'POST' })
          toast('Đã bỏ lịch hẹn')
          onReload()
        }}
        onClose={close}
        onReload={onReload}
      />
    </>
  )
}

export function AdminMemberDetailPage() {
  const { id } = useParams<{ id: string }>()
  const member = useApi<MemberDetail>(id ? `/admin/members/${id}` : null)
  return (
    <main>
      <AsyncState loading={member.loading} error={member.error} empty={!member.data} emptyText="Tụi mình không tìm thấy bạn này." onRetry={member.reload}>
        {member.data && <MemberRecord key={id} detail={member.data} onReload={member.reload} />}
      </AsyncState>
    </main>
  )
}
