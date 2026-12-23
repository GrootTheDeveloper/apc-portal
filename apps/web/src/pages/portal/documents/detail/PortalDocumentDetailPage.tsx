import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { safeHttpUrl } from '../../../../lib/content'
import { documentAuthor, documentDate, fileKind, fileSize, shortDate } from '../../../../lib/documents'
import { FileTile } from '../../../admin/documents/FileTile'
import { type DocumentItem, downloadUrl } from '../../../admin/documents/types'

export function PortalDocumentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<DocumentItem>(id ? `/portal/documents/${id}` : null)
  const version = data?.currentVersion
  const link = data && !version ? safeHttpUrl(data.linkUrl) : null
  const kind = fileKind(version?.mimeType)

  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!data} emptyText="Tụi mình không tìm thấy tài liệu này. Bạn xem lại ở mục Tài liệu nhé." onRetry={reload}>
        {data && (
          <>
            <Seo title={data.title} description="Tài liệu nội bộ APC dành cho thành viên." path={`/portal/documents/${id}`} robots="noindex, nofollow" />
            <div className="flex items-start gap-3">
              <FileTile kind={kind} />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[26px] font-bold leading-tight [overflow-wrap:anywhere]">{data.title}</h1>
                <p className="text-muted">
                  {data.category}
                  {version && `. ${kind.label}, ${fileSize(version.size)}, bản ${version.versionNumber}`}
                </p>
                <p className="text-muted">
                  {documentAuthor(data)} đã đưa lên ngày {shortDate(documentDate(data))}
                </p>
              </div>
            </div>
            {data.description && <p className="mt-3 whitespace-pre-line [overflow-wrap:anywhere]">{data.description}</p>}
            <div className="mt-4 max-sm:[&>.btn]:w-full">
              {version?.scanStatus === 'CLEAN' && (
                <a className={buttonClass()} href={downloadUrl(data.id, version.id)}>
                  <Icon name="download" className="text-[20px]" />
                  Tải tài liệu
                </a>
              )}
              {version && version.scanStatus !== 'CLEAN' && <p className="admin-note admin-note-gold">Tệp đang được quét, bạn quay lại sau ít phút nhé.</p>}
              {link && (
                <a className={buttonClass()} href={link} target="_blank" rel="noopener noreferrer">
                  <Icon name="open_in_new" className="text-[20px]" />
                  Mở liên kết
                </a>
              )}
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}
