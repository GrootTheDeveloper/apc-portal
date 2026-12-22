import { Link, useLocation } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { buttonClass } from '../../components/buttonClass'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { AboutHero } from './sections/AboutHero'
import { ContactSection } from './sections/ContactSection'
import { DepartmentsSection } from './sections/DepartmentsSection'
import { ValuesSection } from './sections/ValuesSection'
import { YearSection } from './sections/YearSection'
import type { AboutData } from './types'

/** Trang Giới thiệu, dữ liệu từ GET /public/about; `state.preview` là bản đang sửa ở quản trị, chưa lưu. */
export function AboutPage() {
  const { state } = useLocation()
  const preview = state?.preview as Partial<AboutData> | undefined
  const about = useApi<AboutData>('/public/about')
  const data = preview ? { departments: [], memberCount: 0, ...about.data, ...preview } : about.data

  return (
    <main>
      <Seo title="Giới thiệu" description={data?.description} path="/about" imageUrl="/assets/home/00-apc-logo.png" />
      {preview && (
        <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-apc-gold px-6 py-3 font-bold text-ink">
          <span>Bạn đang xem trước, các thay đổi này chưa được lưu.</span>
          <Link to="/admin/organization/profile" state={{ draft: state.draft }} className={buttonClass('outline')}>
            ← Quay lại chỉnh sửa
          </Link>
        </div>
      )}
      <AboutHero data={data} failed={!data && !!about.error} />
      <ValuesSection />
      {data ? (
        data.departments.length > 0 && <DepartmentsSection departments={data.departments} />
      ) : (
        <div className="mx-auto w-full max-w-container-max px-4 pt-10 md:px-8 lg:pt-[76px]">
          <AsyncState loading={about.loading} error={about.error} empty={false} skeleton="cards" onRetry={about.reload}>
            {null}
          </AsyncState>
        </div>
      )}
      <YearSection />
      {data && <ContactSection data={data} />}
    </main>
  )
}
