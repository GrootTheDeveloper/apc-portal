import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog, type ConfirmValues } from '../../../components/ConfirmDialog'
import { DataRequestBadge, DataRequestInfo } from '../../../components/DataRequestInfo'
import { DataRequestList } from '../../../components/DataRequestList'
import { inputClass, labelClass } from '../../../components/formClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api } from '../../../lib/api'
import { type AdminDataRequest, requesterName } from '../../../lib/dataRequests'

/** PAGE-MGT-DATA-01 — yêu cầu dữ liệu của mọi thành viên (chỉ BOARD). */
export function AdminDataRequestListPage() {
  return (
    <main>
      <Seo title="Yêu cầu dữ liệu cá nhân" robots="noindex, nofollow" path="/admin/data-requests" />
      <h1 className="sr-only">Yêu cầu dữ liệu cá nhân</h1>
      <DataRequestList base="/admin/data-requests" emptyText="Chưa có yêu cầu nào." />
    </main>
  )
}

type Action = 'start' | 'complete' | 'export' | 'anonymize' | 'reject'

/** PAGE-MGT-DATA-02 — xử lý một yêu cầu. */
export function AdminDataRequestDetailPage() {
  const { id = '' } = useParams()
  const path = `/admin/data-requests/${encodeURIComponent(id)}`
  const request = useApi<AdminDataRequest>(path)
  return (
    <main>
      <Seo title="Xử lý yêu cầu dữ liệu" robots="noindex, nofollow" path="/admin/data-requests" />
      <AsyncState loading={request.loading} error={request.error} empty={!request.data} onRetry={request.reload}>
        {request.data && <Detail key={request.data.updatedAt} request={request.data} path={path} onChanged={request.reload} />}
      </AsyncState>
    </main>
  )
}

function Detail({ request, path, onChanged }: { request: AdminDataRequest; path: string; onChanged: () => void }) {
  const { user } = useAuth()
  const [action, setAction] = useState<Action | null>(null)
  const [result, setResult] = useState('')
  useUnsaved(result !== '')
  const { requester, type, status, updatedAt } = request
  const name = requesterName(request)
  const own = !!requester && requester.id === user?.id
  // Hai loại này làm bằng tay rồi ghi kết quả; xuất và xóa có nút riêng.
  const byHand = type === 'CORRECTION' || (type === 'PHOTO_REMOVAL' && !!requester)

  const dialogs: Record<Action, { title: string; description: string; confirmLabel: string; danger?: boolean }> = {
    start: {
      title: 'Nhận xử lý yêu cầu?',
      description: `Yêu cầu của ${name} chuyển sang Đang xử lý. Xác minh đúng người gửi trước khi thực hiện.`,
      confirmLabel: 'Nhận xử lý',
    },
    complete: {
      title: 'Hoàn thành yêu cầu?',
      description: `${name} sẽ thấy kết quả bạn vừa ghi. Không chuyển lại trạng thái được.`,
      confirmLabel: 'Hoàn thành',
    },
    export: {
      title: 'Tạo file xuất?',
      description: `Tạo file dữ liệu cá nhân của ${name} theo phạm vi đã yêu cầu. Chỉ người này tải được, trong 24 giờ. Yêu cầu chuyển sang Hoàn thành.`,
      confirmLabel: 'Tạo file',
    },
    anonymize: {
      title: 'Ẩn danh hồ sơ?',
      description: `Xóa vĩnh viễn ảnh đại diện, email liên hệ, số điện thoại, lớp, phần giới thiệu, link cá nhân, kỹ năng, lĩnh vực quan tâm của ${name} và thu hồi mọi đồng ý. Họ tên, MSSV, lịch sử hoạt động giữ lại. Không hoàn tác được.`,
      confirmLabel: 'Ẩn danh hồ sơ',
      danger: true,
    },
    reject: {
      title: 'Từ chối yêu cầu?',
      description: `${name} sẽ thấy lý do từ chối. Không chuyển lại trạng thái được.`,
      confirmLabel: 'Từ chối',
      danger: true,
    },
  }
  const dialog = dialogs[action ?? 'start']

  async function run({ reason }: ConfirmValues) {
    if (action === 'export' || action === 'anonymize') {
      await api(`${path}/${action}`, { body: { updatedAt } })
    } else {
      const body =
        action === 'start'
          ? { status: 'PROCESSING' }
          : action === 'complete'
            ? { status: 'COMPLETED', result }
            : { status: 'REJECTED', reason }
      await api(path, { method: 'PATCH', body: { ...body, updatedAt } })
    }
    setAction(null)
    onChanged()
  }

  return (
    <div>
      <AdminPanel
        actions={<>
      {!own && status === 'NEW' && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setAction('start')}>
            Nhận xử lý
          </Button>
        </div>
      )}
          {!own && status === 'PROCESSING' && (
          <div className="admin-actions">
            {byHand && (
              <Button type="button" disabled={result.trim() === ''} onClick={() => setAction('complete')}>
                Hoàn thành
              </Button>
            )}
            {type === 'EXPORT' && requester && (
              <Button type="button" onClick={() => setAction('export')}>
                Tạo file xuất
              </Button>
            )}
            {type === 'DELETION' && requester && (
              <Button type="button" onClick={() => setAction('anonymize')}>
                Ẩn danh hồ sơ
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setAction('reject')}>
              Từ chối
            </Button>
          </div>
          )}
        </>}
        filters={<>
        <DataRequestBadge status={status} admin />
        <h1 className="admin-title">{requester ? <Link className="hover:underline" to={`/admin/members/${requester.id}`}>
          {name}
          {requester.studentId && ` · ${requester.studentId}`}
        </Link> : name}</h1>
        {request.handledBy && <span className="text-muted">Người xử lý: {request.handledBy.fullName}</span>}
        </>}
      >
      {!requester && (
        <dl className="admin-body admin-fields">
          {[
            ['Người gửi', 'Người ngoài CLB, không có tài khoản'],
            ['Email', request.subjectEmail],
            ['Số Zalo', request.subjectPhone],
            ['MSSV', request.subjectStudentId],
          ].map(([label, value]) => value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <DataRequestInfo request={request} downloadable={false} admin />
      </AdminPanel>

      {own && (status === 'NEW' || status === 'PROCESSING') && (
        <p className="admin-note admin-note-gold">
          Đây là yêu cầu của chính bạn. Cần một thành viên Ban Chủ nhiệm khác xử lý.
        </p>
      )}
      {!requester && type !== 'CORRECTION' && (status === 'NEW' || status === 'PROCESSING') && (
        <p className="admin-note admin-note-gold">
          Người gửi không có tài khoản nên web chưa tự làm được yêu cầu này. Bạn xử lý ngoài web rồi báo lại cho họ giúp tụi mình nhé.
        </p>
      )}
      {!own && status === 'PROCESSING' && byHand && (
        <section className="admin-panel admin-body flex flex-col gap-3">
          <label className={labelClass}>
            {type === 'CORRECTION' ? 'kết quả xử lý (sửa dữ liệu ở trang thành viên trước, rồi ghi đã sửa gì)' : 'kết quả xử lý (gỡ ảnh trước, rồi ghi đã gỡ ở đâu)'}
            <textarea
              className={`${inputClass} min-h-28 resize-y`}
              value={result}
              maxLength={1000}
              onChange={(event) => setResult(event.target.value)}
            />
          </label>
        </section>
      )}

      <ConfirmDialog
        {...dialog}
        open={action !== null}
        reason={action === 'reject' ? 'required' : 'none'}
        onConfirm={run}
        onClose={() => setAction(null)}
        onReload={onChanged}
      />
    </div>
  )
}
