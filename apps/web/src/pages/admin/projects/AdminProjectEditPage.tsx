import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { ProjectEditor } from './ProjectEditor'
import { type AdminProjectDetail, PROJECTS } from './projects'

/** Tab Hiện trên web của một dự án. */
export function AdminProjectEditPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<AdminProjectDetail>(id ? `${PROJECTS}/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {data && (
          <>
            <PageTitle title={data.title} />
            <ProjectEditor key={data.id} project={data} />
          </>
        )}
      </AsyncState>
    </main>
  )
}
