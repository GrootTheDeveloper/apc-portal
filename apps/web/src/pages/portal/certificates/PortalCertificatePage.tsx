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
  const back = (
    <Link data-back to="/portal/journey?tab=certificates" className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
      <Icon name="arrow_back" className="text-[20px]" />
      Giấy của bạn
    </Link>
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
