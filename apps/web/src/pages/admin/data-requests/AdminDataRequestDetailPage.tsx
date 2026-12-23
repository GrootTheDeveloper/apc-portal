import { type ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ModalCloseButton, ModalTitle } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { type AdminDataRequest, type DataRequestType, doneMessage, requesterName, SCOPE_LABEL } from '../../../lib/dataRequests'
import { formatDateTime } from '../../../lib/format'
import { fieldErrors } from '../../../lib/formErrors'
import { zaloLink } from '../../../lib/zalo'
import { phoneText } from '../../portal/members/types'

type Found = Record<'applications' | 'registrations' | 'attendances' | 'deliveries' | 'certificates' | 'contacts' | 'reminders', number> & { isMember: boolean; text: string }

const VERB: Record<DataRequestType, string> = {
  EXPORT: 'yêu cầu xem dữ liệu',
  CORRECTION: 'yêu cầu sửa dữ liệu',
  DELETION: 'yêu cầu xóa dữ liệu',
  STOP_CONTACT: 'nhờ đừng liên hệ nữa',
  PHOTO_REMOVAL: 'yêu cầu gỡ ảnh',
}
const WORK: Record<DataRequestType, string> = { EXPORT: 'Tạo tệp dữ liệu', CORRECTION: 'Sửa dữ liệu', DELETION: 'Xóa dữ liệu', STOP_CONTACT: 'Gắn nhãn đừng liên hệ', PHOTO_REMOVAL: 'Gỡ ảnh' }

/** Tên bảng và cách đếm; ba dòng cuối hiếm nên chỉ hiện khi có. */
const FOUND_ROWS = [
  { key: 'applications', none: 'Đơn tuyển', unit: 'đơn tuyển' },
  { key: 'registrations', none: 'Lần giữ chỗ', unit: 'lần giữ chỗ' },
  { key: 'attendances', none: 'Lần điểm danh', unit: 'lần điểm danh' },
  { key: 'deliveries', none: 'Thư đã gửi', unit: 'thư đã gửi' },
  { key: 'certificates', unit: 'giấy xác nhận' },
  { key: 'contacts', unit: 'thẻ liên hệ' },
  { key: 'reminders', unit: 'lời nhắc hoặc lời mời nộp đơn' },
] as const

/** PAGE-MGT-DATA-02: hộp ba bước để xử lý một yêu cầu. */
export function AdminDataRequestDetailPage() {
  const { id = '' } = useParams()
  const path = `/admin/data-requests/${encodeURIComponent(id)}`
  const request = useApi<AdminDataRequest>(path)
  return (
    <>
      <Seo title="Xử lý yêu cầu dữ liệu" robots="noindex, nofollow" path="/admin/data-requests" />
      <AsyncState loading={request.loading} error={request.error} empty={false} onRetry={request.reload}>
        {request.data && <Detail request={request.data} path={path} onChanged={request.reload} />}
      </AsyncState>
    </>
  )
}

function Step({ number, title, active = false, children }: { number: number; title: string; active?: boolean; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[30px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      <span aria-hidden className={`grid h-[30px] w-[30px] place-items-center rounded-full text-[14.5px] font-extrabold text-paper ${active ? 'bg-apc-blue' : 'bg-ink'}`}>
        {number}
      </span>
      <h2 className="self-center text-[16px] font-extrabold leading-tight">{title}</h2>
      <div className="col-start-2 grid min-w-0 gap-2">{children}</div>
    </li>
  )
}

const TONES = { danger: 'font-bold text-apc-red-deep', plain: 'font-bold', none: 'text-muted' }

type Row = { label: string; value: string; tone: keyof typeof TONES }

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="grid gap-1">
      {rows.map(({ label, value, tone }) => (
        <li key={label} className="flex min-h-[38px] items-center justify-between gap-3 rounded-lg bg-soft px-2.5 py-1.5">
          <b>{label}</b>
          <span className={`text-right text-[14.5px] ${TONES[tone]}`}>{value}</span>
        </li>
      ))}
    </ul>
  )
}

function Detail({ request, path, onChanged }: { request: AdminDataRequest; path: string; onChanged: () => void }) {
  const { user } = useAuth()
  const toast = useToast()
  const { requester, type, status, updatedAt, exportFile } = request
  const name = requesterName(request)
  const own = !!requester && requester.id === user?.id
  /** Ban Chủ nhiệm ghi giúp: làm xong còn phải nhắn báo rồi mới đóng. */
  const byHand = request.subjectName !== null
  const open = status === 'NEW' || status === 'PROCESSING'
  const verified = status !== 'NEW'
  /** hai loại này sửa ở trang khác rồi ghi lại đã làm gì */
  const manual = type === 'CORRECTION' || type === 'PHOTO_REMOVAL'
  const working = status === 'PROCESSING' && !own

  const found = useApi<Found>(open && !requester && (type === 'EXPORT' || type === 'DELETION') ? `${path}/found` : null)
  const [result, setResult] = useState('')
  const [resultError, setResultError] = useState<string[]>()
  const [asking, setAsking] = useState<'erase' | 'reject' | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<{ message: string; stale: boolean } | null>(null)
  useUnsaved(open && result.trim() !== '' && !busy)

  async function run(work: () => Promise<unknown>, message?: string) {
    if (busy) return
    setBusy(true)
    setFailed(null)
    try {
      await work()
      setResultError(undefined)
      if (message) toast(message)
      onChanged()
    } catch (caught) {
      const { result: messages } = fieldErrors(caught)
      if (messages) setResultError(messages)
      else setFailed({ message: caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.', stale: caught instanceof ApiError && caught.status === 409 })
    } finally {
      setBusy(false)
    }
  }
  const patch = (body: object, seen = updatedAt) => api<AdminDataRequest>(path, { method: 'PATCH', body: { ...body, updatedAt: seen } })
  const createFile = () => run(() => api(`${path}/export`, { body: { updatedAt } }), type === 'EXPORT' && !byHand ? `Đã tạo tệp, ${name} tải được trong 24 giờ` : 'Đã tạo tệp dữ liệu')
  const finish = () => run(() => patch({ status: 'COMPLETED', ...(manual ? { result: result.trim() } : {}) }), 'Đã đóng yêu cầu, bạn xem lại ở mục Đã xong')

  const ready = manual ? result.trim() !== '' : request.executedAt !== null
  /** tệp chỉ người vừa tạo tải được, người khác thì tạo lại */
  const fileReady = byHand && exportFile?.status === 'READY' && request.handledBy?.id === user?.id

  return (
    <>
      <ModalTitle>{`${name} ${VERB[type]}`}</ModalTitle>
      <div className="px-2 pb-4">
        {own && open && <p className="admin-note admin-note-gold">Đây là yêu cầu của chính bạn, nên bạn nhờ một bạn khác trong Ban Chủ nhiệm xử lý giúp nhé.</p>}
        {failed && (
          <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center justify-between gap-2">
            {failed.message}
            {failed.stale && (
              <Button
                variant="outline"
                onClick={() => {
                  setFailed(null)
                  onChanged()
                }}
              >
                Tải lại
              </Button>
            )}
          </div>
        )}
        {!open ? (
          <Closed request={request} />
        ) : (
          <ol className="grid gap-4">
            <Step number={1} title="Xác minh đúng người" active={!verified}>
              <Identity request={request} />
              <label className={`flex min-h-11 w-fit items-center gap-2.5 font-bold ${verified || own ? '' : 'cursor-pointer'}`}>
                <input type="checkbox" className="h-[21px] w-[21px] accent-apc-blue" checked={verified} disabled={own || busy} aria-disabled={verified} onChange={() => !verified && run(() => patch({ status: 'PROCESSING' }))} />
                Đã hỏi và xác nhận đúng người
              </label>
            </Step>

            <Step number={2} title={WORK[type]} active={verified && !request.executedAt}>
              {request.executedAt && request.result ? (
                <p className="admin-note !mb-0 flex items-start gap-2.5">
                  <Icon name="check_circle" className="text-[20px]" />
                  {request.result}
                </p>
              ) : requester && type === 'DELETION' ? (
                <Rows
                  rows={[
                    { label: 'Ảnh, email và số Zalo liên hệ', value: 'Xóa', tone: 'danger' },
                    { label: 'Lớp, phần tự giới thiệu, kỹ năng', value: 'Xóa', tone: 'danger' },
                    { label: 'Các lần đồng ý hiện trên web', value: 'Thu hồi', tone: 'danger' },
                    { label: 'Họ tên, MSSV, lịch sử hoạt động', value: 'Giữ lại vì CLB cần', tone: 'plain' },
                  ]}
                />
              ) : requester && type === 'EXPORT' ? (
                <Rows rows={request.scopes.map((scope) => ({ label: SCOPE_LABEL[scope], value: 'Có trong tệp', tone: 'plain' }))} />
              ) : !manual && type !== 'STOP_CONTACT' ? (
                <FoundRows found={found} erasing={type === 'DELETION'} />
              ) : null}

              {manual && (
                <>
                  {!byHand && <p className="whitespace-pre-wrap rounded-lg bg-soft px-3 py-2 [overflow-wrap:anywhere]">{request.reason}</p>}
                  {request.imageUrl && (
                    <a href={safeHttpUrl(request.imageUrl)} target="_blank" rel="noreferrer" className="font-bold text-apc-blue underline [overflow-wrap:anywhere]">
                      {request.imageUrl}
                      <span className="sr-only"> (mở tab mới)</span>
                    </a>
                  )}
                  {requester && type === 'CORRECTION' && (
                    <Link className={buttonClass('outline', 'w-fit')} to={`/admin/members/${requester.id}`}>
                      <Icon name="person" className="text-[20px]" />
                      Mở hồ sơ để sửa
                    </Link>
                  )}
                  <label className={labelClass}>
                    {type === 'CORRECTION' ? 'Bạn đã sửa gì?' : 'Bạn đã gỡ ảnh ở đâu?'}
                    <textarea
                      rows={3}
                      className={`${inputClass} resize-y`}
                      value={result}
                      maxLength={1000}
                      disabled={!working || busy}
                      aria-invalid={!!resultError}
                      onChange={(event) => {
                        setResult(event.target.value)
                        setResultError(undefined)
                      }}
                    />
                    <FieldError messages={resultError} />
                  </label>
                </>
              )}

              {found.data?.isMember && type === 'DELETION' && !request.executedAt && (
                <p className="admin-note admin-note-gold !mb-0">Bạn ấy đã là thành viên nên dữ liệu nằm trong hồ sơ. Bạn nhờ bạn ấy tự gửi yêu cầu ở trang Quyền riêng tư giúp tụi mình nhé.</p>
              )}
              {!manual && (
                <div className="flex flex-wrap gap-2">
                  {fileReady && (
                    <a className={buttonClass('outline')} href={`/api/portal/exports/${encodeURIComponent(exportFile.id)}/download`}>
                      <Icon name="download" className="text-[20px]" />
                      Tải tệp về máy
                    </a>
                  )}
                  {!fileReady && (type === 'EXPORT' ? !request.executedAt || exportFile !== null : byHand && !request.executedAt) && (
                    <Button variant="outline" disabled={!working || busy || (type === 'DELETION' && found.data?.text === '')} onClick={createFile}>
                      <Icon name="download" className="text-[20px]" />
                      {type === 'EXPORT' ? 'Tạo tệp dữ liệu của bạn ấy' : 'Tải dữ liệu của bạn ấy'}
                    </Button>
                  )}
                  {type === 'DELETION' && !request.executedAt && (
                    <Button variant="danger" disabled={!working || busy || (!requester && (!found.data || found.data.isMember))} onClick={() => setAsking('erase')}>
                      <Icon name="delete" className="text-[20px]" />
                      Xóa dữ liệu của bạn ấy
                    </Button>
                  )}
                </div>
              )}
              {!verified && !own && <p className="text-[14.5px] text-muted">Bạn xác nhận đúng người ở bước 1 trước nhé.</p>}
            </Step>

            <Step number={3} title="Báo lại cho bạn ấy" active={ready && working}>
              {byHand ? <Message request={request} name={name} enabled={ready && working} /> : <p className="text-muted">Bạn ấy có tài khoản nên khi yêu cầu đóng lại, web sẽ tự báo ở chuông thông báo.</p>}
              {(byHand || manual) && (
                <>
                  <Button className="w-fit disabled:!bg-[#dde4ee] disabled:!text-muted disabled:!opacity-100" disabled={!ready || !working || busy} onClick={finish}>
                    <Icon name="check" className="text-[20px]" />
                    {byHand ? 'Đã báo và đóng yêu cầu' : 'Đóng yêu cầu'}
                  </Button>
                  <p className="text-[14.5px] text-muted">
                    {byHand ? `Bạn có thể bấm nút này sau khi đã ${type === 'DELETION' ? 'xóa' : 'làm xong bước 2'} và nhắn báo xong.` : 'Bạn ghi lại đã làm gì ở bước 2 rồi bấm nút này nhé.'} Khi đóng lại, yêu cầu sẽ chuyển sang mục Đã xong.
                  </p>
                </>
              )}
            </Step>
          </ol>
        )}
      </div>
      <div className="admin-actions">
        {open && !own && !request.executedAt && (
          <button type="button" disabled={busy} onClick={() => setAsking('reject')} className="mr-auto min-h-11 text-left font-bold text-apc-blue underline">
            Không xác minh được, đóng yêu cầu
          </button>
        )}
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>

      <ConfirmDialog
        open={asking === 'erase'}
        danger
        title={`Bạn muốn xóa dữ liệu của ${name}?`}
        description={
          <div className="grid gap-3">
            <p>
              {requester
                ? 'Thao tác này sẽ xóa hẳn ảnh, cách liên lạc, phần tự giới thiệu và thu hồi mọi đồng ý của bạn ấy. Dữ liệu đã xóa sẽ không lấy lại được.'
                : found.data?.text
                  ? `Thao tác này sẽ xóa hẳn ${found.data.text}. Dữ liệu đã xóa sẽ không lấy lại được.`
                  : 'Tụi mình không tìm thấy dữ liệu nào của bạn ấy. Khi bạn bấm xóa, tụi mình sẽ tìm lại một lần nữa và ghi lại kết quả.'}
            </p>
            <p className="admin-note admin-note-gold !mb-0 flex items-start gap-2.5">
              <Icon name="info" className="text-[20px]" />
              {requester ? 'Họ tên, MSSV và lịch sử hoạt động vẫn được giữ lại vì CLB cần.' : 'Danh sách đã nộp trường vẫn được giữ lại vì trường cần.'}
            </p>
          </div>
        }
        confirmLabel="Xóa dữ liệu của 1 bạn"
        confirmIcon="delete"
        reason="none"
        onConfirm={async () => {
          await api(`${path}/${requester ? 'anonymize' : 'erase'}`, { body: { updatedAt } })
          toast(`Đã xóa dữ liệu của ${name}`)
          onChanged()
        }}
        onClose={() => setAsking(null)}
        onReload={onChanged}
      />
      <ConfirmDialog
        open={asking === 'reject'}
        danger
        title="Đóng yêu cầu này?"
        description={byHand ? 'Tụi mình sẽ không xem, sửa hay xóa gì. Nếu bạn ấy nhắn lại, bạn ghi một yêu cầu mới nhé.' : `${name} sẽ thấy lý do bạn ghi ở đây và có thể gửi lại yêu cầu mới.`}
        confirmLabel="Đóng yêu cầu"
        defaultReason="Tụi mình chưa xác minh được đúng người gửi."
        onConfirm={async ({ reason }) => {
          // Yêu cầu mới phải qua bước đang xử lý rồi mới đóng được.
          const seen = status === 'NEW' ? (await patch({ status: 'PROCESSING' })).updatedAt : updatedAt
          await patch({ status: 'REJECTED', reason }, seen)
          toast('Đã đóng yêu cầu')
          onChanged()
        }}
        onClose={() => setAsking(null)}
        onReload={onChanged}
      />
    </>
  )
}

/** Cách liên lạc để hỏi lại đúng người. */
function Identity({ request }: { request: AdminDataRequest }) {
  const parts = request.requester
    ? [request.requester.studentId && `MSSV ${request.requester.studentId}`]
    : [request.subjectPhone && `Zalo ${phoneText(request.subjectPhone)}`, request.subjectEmail, request.subjectStudentId && `MSSV ${request.subjectStudentId}`]
  const text = parts.filter(Boolean).join(', ')
  return text ? <p className="text-muted [overflow-wrap:anywhere]">{text}</p> : null
}

function FoundRows({ found, erasing }: { found: ReturnType<typeof useApi<Found>>; erasing: boolean }) {
  const { data } = found
  return (
    <AsyncState compact loading={found.loading} error={found.error} empty={false} onRetry={found.reload}>
      {data && (
        <Rows
          rows={[
            ...FOUND_ROWS.flatMap((row): Row[] => {
              const count = data[row.key]
              if (count > 0) return [{ label: `${count} ${row.unit}`, value: erasing ? 'Xóa' : 'Có trong tệp', tone: erasing ? 'danger' : 'plain' }]
              return 'none' in row ? [{ label: row.none, value: 'Không có', tone: 'none' }] : []
            }),
            ...(erasing ? [{ label: 'Danh sách đã nộp trường', value: 'Giữ lại vì trường cần', tone: 'plain' as const }] : []),
          ]}
        />
      )}
    </AsyncState>
  )
}

function Message({ request, name, enabled }: { request: AdminDataRequest; name: string; enabled: boolean }) {
  const text = doneMessage(name, request)
  if (enabled && !zaloLink(request.subjectPhone)) {
    return (
      <>
        {request.subjectEmail && <p className="text-muted">Tụi mình chưa có số Zalo của bạn ấy, bạn chép tin này gửi qua email giúp nhé.</p>}
        <CopyMessage text={text} to="person" />
      </>
    )
  }
  return (
    <div className={`rounded-xl bg-apc-blue-pale p-3.5 ${enabled ? '' : 'opacity-70'}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <b>Tin nhắn gửi {name.trim().split(/\s+/).at(-1)}</b>
        {enabled ? (
          <ZaloButton phone={request.subjectPhone} text={text} />
        ) : (
          <Button variant="blue" disabled>
            <Icon name="chat" className="text-[20px]" />
            Nhắn Zalo
          </Button>
        )}
      </div>
      <p className="rounded-[10px] bg-paper px-3 py-2.5 [overflow-wrap:anywhere]">{text}</p>
    </div>
  )
}

function Closed({ request }: { request: AdminDataRequest }) {
  const rows: [string, string | null | undefined][] = [
    ['Kết quả', request.status === 'REJECTED' ? `Không làm được. ${request.rejectReason ?? ''}` : request.result],
    ['Link bài có ảnh', request.imageUrl],
    ['Lời nhắn của bạn ấy', request.subjectName ? null : request.reason],
    ['Gửi lúc', formatDateTime(request.createdAt)],
    ['Đóng lúc', request.closedAt && formatDateTime(request.closedAt)],
    ['Người xử lý', request.handledBy?.fullName],
  ]
  return (
    <dl className="admin-fields">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="whitespace-pre-wrap">{value}</dd>
            </div>
          ),
      )}
    </dl>
  )
}
