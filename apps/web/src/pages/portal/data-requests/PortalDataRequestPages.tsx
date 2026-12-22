import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { DataRequestBadge, DataRequestInfo } from '../../../components/DataRequestInfo'
import { DataRequestList } from '../../../components/DataRequestList'
import { inputClass, labelClass } from '../../../components/formClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { type DataRequest, type DataRequestType, type DataScope, SCOPE_LABEL, TYPE_LABEL } from '../../../lib/dataRequests'
import { fieldErrors } from '../../../lib/formErrors'
import { useDirtyFormWarning } from '../../admin/content/projectTypes'

/** PAGE-MEM-13 — yêu cầu dữ liệu đã gửi. */
export function PortalDataRequestListPage() {
  return (
    <main>
      <Seo title="Dữ liệu cá nhân — APC Portal" robots="noindex, nofollow" path="/portal/data-requests" />
      <h1 className="portal-title">Dữ liệu cá nhân</h1>
      <DataRequestList
        base="/portal/data-requests"
        emptyText="Bạn chưa gửi yêu cầu nào."
        actions={
          <Link className={buttonClass('primary')} to="/portal/data-requests/new">
            Gửi yêu cầu
          </Link>
        }
      />
    </main>
  )
}

const TYPE_HINT: Record<DataRequestType, string> = {
  EXPORT: 'Nhận một file CSV chứa dữ liệu của bạn. Chỉ bạn tải được, trong 24 giờ kể từ lúc tạo file. Nhật ký bảo mật không nằm trong file.',
  CORRECTION: 'Ghi rõ thông tin đang sai và thông tin đúng trong phần lý do.',
  DELETION:
    'Xóa ảnh đại diện, email liên hệ, số điện thoại, kỹ năng, lĩnh vực quan tâm và thu hồi mọi đồng ý công khai. Họ tên, MSSV, lịch sử hoạt động được giữ lại làm định danh tối thiểu. Dữ liệu khác (hồ sơ ứng tuyển, đăng ký sự kiện) xử lý theo thời hạn lưu giữ trong chính sách.',
}

/** PAGE-MEM-14 — gửi yêu cầu mới. */
export function PortalDataRequestNewPage() {
  const navigate = useNavigate()
  const [type, setType] = useState<DataRequestType>('EXPORT')
  const [scopes, setScopes] = useState<DataScope[]>(['PROFILE'])
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  useDirtyFormWarning(!pending && (reason !== '' || type !== 'EXPORT' || scopes.join() !== 'PROFILE'))
  const fields = fieldErrors(error)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      const created = await api<DataRequest>('/portal/data-requests', {
        body: { type, reason, ...(type === 'DELETION' ? {} : { scopes }) },
      })
      navigate(`/portal/data-requests/${created.id}`, { replace: true })
    } catch (caught) {
      setError(caught)
      setPending(false)
    }
  }

  const fieldError = (name: string) =>
    fields[name]?.map((message) => (
      <span key={message} role="alert" className="font-body text-[15px] font-bold text-apc-red">
        {message}
      </span>
    ))

  return (
    <main>
      <Seo title="Gửi yêu cầu dữ liệu — APC Portal" robots="noindex, nofollow" path="/portal/data-requests/new" />
      <h1 className="sr-only">Gửi yêu cầu dữ liệu</h1>
      <form noValidate onSubmit={handleSubmit}>
        <AdminPanel>
          <div className="admin-body grid gap-3">
            <label className={labelClass}>
              loại yêu cầu
              <select className={inputClass} value={type} onChange={(event) => setType(event.target.value as DataRequestType)}>
                {Object.entries(TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p className="rounded-md bg-soft px-3 py-2">{TYPE_HINT[type]}</p>

            {type !== 'DELETION' && (
              <fieldset className="grid sm:grid-cols-2">
                <legend className="text-[13px] font-bold text-muted">phạm vi dữ liệu</legend>
                {(Object.entries(SCOPE_LABEL) as [DataScope, string][]).map(([scope, label]) => (
                  <label key={scope} className="flex min-h-9 items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-apc-blue"
                      checked={scopes.includes(scope)}
                      onChange={(event) =>
                        setScopes((current) => (event.target.checked ? [...current, scope] : current.filter((item) => item !== scope)))
                      }
                    />
                    {label}
                  </label>
                ))}
                {fieldError('scopes')}
              </fieldset>
            )}

            <label className={labelClass}>
              lý do
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                value={reason}
                maxLength={1000}
                required
                aria-invalid={!!fields.reason}
                onChange={(event) => setReason(event.target.value)}
              />
              {fieldError('reason')}
            </label>

            {error !== null && Object.keys(fields).length === 0 && (
              <p role="alert" className="admin-note admin-note-red">
                {error instanceof ApiError ? error.message : 'Không gửi được yêu cầu. Vui lòng thử lại.'}
              </p>
            )}
          </div>
          <div className="admin-actions">
            <Link className={buttonClass('outline')} to="/portal/data-requests">
              Hủy
            </Link>
            <Button type="submit" disabled={pending}>
              {pending ? 'Đang gửi…' : 'Gửi yêu cầu'}
            </Button>
          </div>
        </AdminPanel>
      </form>
    </main>
  )
}

/** PAGE-MEM-15 — trạng thái, kết quả và file xuất của một yêu cầu. */
export function PortalDataRequestDetailPage() {
  const { id = '' } = useParams()
  const request = useApi<DataRequest>(`/portal/data-requests/${encodeURIComponent(id)}`)
  return (
    <main>
      <Seo title="Chi tiết yêu cầu dữ liệu — APC Portal" robots="noindex, nofollow" path="/portal/data-requests" />
      <AsyncState loading={request.loading} error={request.error} empty={!request.data} onRetry={request.reload}>
        {request.data && (
          <AdminPanel
            filters={
              <>
                <h1 className="admin-title">{TYPE_LABEL[request.data.type]}</h1>
                <span className="self-center">
                  <DataRequestBadge status={request.data.status} admin />
                </span>
              </>
            }
          >
            <DataRequestInfo request={request.data} downloadable admin />
          </AdminPanel>
        )}
      </AsyncState>
    </main>
  )
}
