import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { PortalBack } from '../../../components/PortalBack'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { type PaperData, paperTitle } from '../../certificates/paper'
import { PaperScreen } from '../../certificates/PaperScreen'

/** PAGE-MEM: một tờ giấy của mình, xem rồi tải hoặc in. */
export function PortalCertificatePage() {
  const { id = '' } = useParams()
  const { data, loading, error, reload } = useApi<PaperData>(`/portal/certificates/${encodeURIComponent(id)}`)
  const back = (
    <PortalBack to="/portal/journey?tab=certificates">Giấy của bạn</PortalBack>
  )
  return (
    <main className="mx-auto max-w-[1000px]">
      {!data && <div className="mb-2">{back}</div>}
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        {data && (
          <>
            <PageTitle title={paperTitle(data)} />
            <PaperScreen paper={data} back={back} />
          </>
        )}
      </AsyncState>
    </main>
  )
}
