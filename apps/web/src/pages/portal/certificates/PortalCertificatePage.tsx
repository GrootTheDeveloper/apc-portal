import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { type PaperData, paperTitle } from '../../certificates/paper'
import { PaperScreen } from '../../certificates/PaperScreen'

/** PAGE-MEM: một tờ giấy của mình, xem rồi tải hoặc in. */
export function PortalCertificatePage() {
  const { id = '' } = useParams()
  const { data, loading, error, reload } = useApi<PaperData>(`/portal/certificates/${encodeURIComponent(id)}`)
  return (
    <main className="mx-auto max-w-[1000px]">
      <AsyncState loading={loading} skeleton="record" error={error} empty={!data} onRetry={reload}>
        {data && (
          <>
            <PageTitle title={paperTitle(data)} />
            <PaperScreen
              paper={data}
              back={
                <Link to="/portal/journey?tab=certificates" className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue max-lg:hidden">
                  <Icon name="arrow_back" className="text-[20px]" />
                  Giấy của bạn
                </Link>
              }
            />
          </>
        )}
      </AsyncState>
    </main>
  )
}
