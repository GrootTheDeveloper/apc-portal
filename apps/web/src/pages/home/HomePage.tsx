import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { buttonClass } from '../../components/buttonClass'
import { HomeJoinBand } from '../../components/JoinBand'
import { RoundBanner } from '../../components/RoundBanner'
import { useApi } from '../../hooks/useApi'
import { useSiteContext } from '../../layouts/siteData'
import type { HomeData } from '../admin/organization/types'
import { ActivitiesSection } from './sections/ActivitiesSection'
import { FacesSection } from './sections/FacesSection'
import { EventsSection } from './sections/EventsSection'
import { HeroSection } from './sections/HeroSection'
import { JudgeSection } from './sections/JudgeSection'
import { NewsSection } from './sections/NewsSection'
import { ProjectsSection } from './sections/ProjectsSection'
import { ValuesSection } from './sections/ValuesSection'
import './home.css'

export function HomePage() {
  const location = useLocation()
  const isPreview = !!location.state?.previewFeatured
  const { data } = useApi<HomeData>('/public/home')
  const { round } = useSiteContext()

  // Trang chủ: mỗi phần vừa một màn hình và cuộn luôn hít trọn vào một phần (CSS trong home.css, chỉ áp dụng màn rộng).
  useEffect(() => {
    document.documentElement.classList.add('snap-home')
    return () => document.documentElement.classList.remove('snap-home')
  }, [])

  return (
    <main>
      {isPreview && (
        <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-apc-gold px-6 py-3 font-bold text-ink">
          <span>Bạn đang xem trước trang chủ với nội dung nổi bật đã chọn.</span>
          <Link className={buttonClass('outline')} to="/admin/organization/featured-content">
            ← Quay lại quản lý
          </Link>
        </div>
      )}
      <HeroSection>{round && <RoundBanner hero round={round} />}</HeroSection>
      <ValuesSection />
      <ActivitiesSection />
      <FacesSection />
      <EventsSection items={data?.events} />
      <JudgeSection />
      <ProjectsSection items={data?.projects} />
      <NewsSection items={data?.news} />
      <HomeJoinBand round={round} />
    </main>
  )
}
