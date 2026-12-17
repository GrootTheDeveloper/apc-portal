import { type DataRequest, type DataRequestStatus, SCOPE_LABEL, STATUS_LABEL, TYPE_LABEL } from '../lib/dataRequests'
import { formatDateTime } from '../lib/format'
import { ExportStatus } from './ExportStatus'

const STATUS_STYLE: Record<DataRequestStatus, string> = {
  NEW: 'bg-apc-blue-pale text-apc-blue',
  PROCESSING: 'bg-ink text-paper',
  COMPLETED: 'bg-apc-blue text-paper',
  REJECTED: 'bg-apc-red text-paper',
}

export function DataRequestBadge({ status }: { status: DataRequestStatus }) {
  return (
    <span className={`inline-flex rounded-md px-2 py-1 font-code text-[13px] font-bold ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
}

/** Nội dung một yêu cầu dữ liệu: loại, phạm vi, lý do, mốc thời gian, kết quả, file xuất. `downloadable`: chỉ người yêu cầu. */
export function DataRequestInfo({ request, downloadable }: { request: DataRequest; downloadable: boolean }) {
  const rows: [string, string | null][] = [
    ['Loại yêu cầu', TYPE_LABEL[request.type]],
    ['Phạm vi dữ liệu', request.scopes.map((scope) => SCOPE_LABEL[scope]).join(' · ')],
    ['Lý do', request.reason],
    ['Gửi lúc', formatDateTime(request.createdAt)],
    ['Bắt đầu xử lý', request.processingAt && formatDateTime(request.processingAt)],
    ['Kết thúc lúc', request.closedAt && formatDateTime(request.closedAt)],
    ['Kết quả', request.result],
    ['Lý do từ chối', request.rejectReason],
  ]
  const file = request.exportFile
  return (
    <div className="flex flex-col gap-6">
      <dl className="rounded-[20px] bg-soft p-5 sm:p-8">
        {rows.map(([label, value]) =>
          value ? (
            <div key={label} className="grid gap-1 border-b-2 border-ink/10 py-3 last:border-0 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
              <dt className="font-code text-[13px] font-bold text-muted">{label}</dt>
              <dd className="whitespace-pre-wrap break-words text-[17px]">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {file && downloadable && <ExportStatus {...file} />}
      {file && !downloadable && (
        <p className="text-[16px] text-muted">
          {file.status === 'EXPIRED'
            ? 'File xuất đã hết hạn.'
            : `File xuất chỉ người yêu cầu tải được, đến ${formatDateTime(file.expiresAt)}.`}
        </p>
      )}
    </div>
  )
}
