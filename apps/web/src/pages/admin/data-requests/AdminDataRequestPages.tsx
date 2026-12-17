import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog, type ConfirmValues } from '../../../components/ConfirmDialog'
import { DataRequestBadge, DataRequestInfo } from '../../../components/DataRequestInfo'
import { DataRequestList } from '../../../components/DataRequestList'
import { inputClass, labelClass } from '../../../components/formClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api } from '../../../lib/api'
import type { AdminDataRequest } from '../../../lib/dataRequests'
import { useDirtyFormWarning } from '../content/projectTypes'

const TITLE = 'font-display text-[clamp(32px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]'

/** PAGE-MGT-DATA-01 — yêu cầu dữ liệu của mọi thành viên (chỉ BOARD). */
export function AdminDataRequestListPage() {
  return (
    <main>
      <Seo title="Yêu cầu dữ liệu cá nhân" robots="noindex, nofollow" path="/admin/data-requests" />
      <h1 className={TITLE}>Yêu cầu dữ liệu cá nhân</h1>
      <p className="mb-8 mt-4 max-w-[60ch] text-[18px] leading-relaxed text-muted">
        Xác minh người gửi, xử lý và ghi kết quả. Mọi thao tác đều được ghi nhật ký.
      </p>
      <DataRequestList base="/admin/data-requests" emptyText="Chưa có yêu cầu nào." />
    </main>
  )
}

type Action = 'start' | 'complete' | 'export' | 'anonymize' | 'reject'

/** PAGE-MGT-DATA-02 — xử lý một yêu cầu. */
export function AdminDataRequestDetailPage() {
  const { id = '' } = useParams()
  const { search } = useLocation()
  const path = `/admin/data-requests/${encodeURIComponent(id)}`
  const request = useApi<AdminDataRequest>(path)
  return (
    <main>
      <Seo title="Xử lý yêu cầu dữ liệu" robots="noindex, nofollow" path="/admin/data-requests" />
      <h1 className={TITLE}>Xử lý yêu cầu dữ liệu</h1>
      <AsyncState loading={request.loading} error={request.error} empty={!request.data} onRetry={request.reload}>
        {request.data && <Detail key={request.data.updatedAt} request={request.data} path={path} onChanged={request.reload} />}
      </AsyncState>
      <div className="mt-8">
        <Link className={buttonClass('outline')} to={{ pathname: '/admin/data-requests', search }}>
          Về danh sách
        </Link>
      </div>
    </main>
  )
}

function Detail({ request, path, onChanged }: { request: AdminDataRequest; path: string; onChanged: () => void }) {
  const { user } = useAuth()
  const [action, setAction] = useState<Action | null>(null)
  const [result, setResult] = useState('')
  useDirtyFormWarning(result !== '')
  const { requester, type, status, updatedAt } = request
  const own = requester.id === user?.id

  const dialogs: Record<Action, { title: string; description: string; confirmLabel: string; danger?: boolean }> = {
    start: {
      title: 'Nhận xử lý yêu cầu?',
      description: `Yêu cầu của ${requester.fullName} chuyển sang Đang xử lý. Xác minh đúng người gửi trước khi thực hiện.`,
      confirmLabel: 'Nhận xử lý',
    },
    complete: {
      title: 'Hoàn thành yêu cầu?',
      description: `${requester.fullName} sẽ thấy kết quả bạn vừa ghi. Không chuyển lại trạng thái được.`,
      confirmLabel: 'Hoàn thành',
    },
    export: {
      title: 'Tạo file xuất?',
      description: `Tạo file dữ liệu cá nhân của ${requester.fullName} theo phạm vi đã yêu cầu. Chỉ người này tải được, trong 24 giờ. Yêu cầu chuyển sang Hoàn thành.`,
      confirmLabel: 'Tạo file',
    },
    anonymize: {
      title: 'Ẩn danh hồ sơ?',
      description: `Xóa vĩnh viễn ảnh đại diện, email liên hệ, số điện thoại, kỹ năng, lĩnh vực quan tâm của ${requester.fullName} và thu hồi mọi đồng ý công khai. Họ tên, MSSV, lịch sử hoạt động giữ lại. Không hoàn tác được.`,
      confirmLabel: 'Ẩn danh hồ sơ',
      danger: true,
    },
    reject: {
      title: 'Từ chối yêu cầu?',
      description: `${requester.fullName} sẽ thấy lý do từ chối. Không chuyển lại trạng thái được.`,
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
    <div className="mt-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <DataRequestBadge status={status} />
        <Link className="break-words text-[18px] font-extrabold underline decoration-2 underline-offset-4" to={`/admin/members/${requester.id}`}>
          {requester.fullName}
          {requester.studentId && ` · ${requester.studentId}`}
        </Link>
        {request.handledBy && <span className="text-[16px] text-muted">Người xử lý: {request.handledBy.fullName}</span>}
      </div>
      <DataRequestInfo request={request} downloadable={false} />

      {own && (status === 'NEW' || status === 'PROCESSING') && (
        <p className="rounded-xl bg-soft p-4 text-[16px] font-bold">
          Đây là yêu cầu của chính bạn. Cần một thành viên Ban Chủ nhiệm khác xử lý.
        </p>
      )}
      {!own && status === 'NEW' && (
        <div>
          <Button type="button" onClick={() => setAction('start')}>
            Nhận xử lý
          </Button>
        </div>
      )}
      {!own && status === 'PROCESSING' && (
        <section className="flex flex-col gap-5">
          {type === 'CORRECTION' && (
            <label className={labelClass}>
              kết quả xử lý (sửa dữ liệu ở trang thành viên trước, rồi ghi đã sửa gì)
              <textarea
                className={`${inputClass} min-h-28 resize-y`}
                value={result}
                maxLength={1000}
                onChange={(event) => setResult(event.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            {type === 'CORRECTION' && (
              <Button type="button" disabled={result.trim() === ''} onClick={() => setAction('complete')}>
                Hoàn thành
              </Button>
            )}
            {type === 'EXPORT' && (
              <Button type="button" onClick={() => setAction('export')}>
                Tạo file xuất
              </Button>
            )}
            {type === 'DELETION' && (
              <Button type="button" onClick={() => setAction('anonymize')}>
                Ẩn danh hồ sơ
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setAction('reject')}>
              Từ chối
            </Button>
          </div>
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
