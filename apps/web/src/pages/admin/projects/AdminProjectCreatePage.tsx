import { PageTitle } from '../../../components/Seo'
import { ProjectEditor } from './ProjectEditor'

/** Dự án được tạo ở lần tự lưu đầu tiên, khi đã có tên. */
export function AdminProjectCreatePage() {
  return (
    <main>
      <PageTitle title="Thêm dự án" />
      <ProjectEditor />
    </main>
  )
}
