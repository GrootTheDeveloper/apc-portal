import { useEffect, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { buttonClass } from '../../components/buttonClass'
import { HomeJoinBand } from '../../components/JoinBand'
import { RoundBanner } from '../../components/RoundBanner'
import { Seo } from '../../components/Seo'
import { SiteSection } from '../../components/SiteSection'
import { useApi } from '../../hooks/useApi'
import { useSite } from '../../hooks/useSite'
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
  // Lựa chọn nổi bật đang đánh dấu ở quản trị, chưa lưu.
  const preview = (location.state as { previewFeatured?: Record<string, string[]> } | null)?.previewFeatured
  const options = useMemo(() => (preview ? ({ method: 'POST', body: preview } as const) : undefined), [preview])
  const { data, error } = useApi<HomeData>(preview ? '/admin/organization/featured-content/preview' : '/public/home', options)
  const { round } = useSiteContext()
  const { site, editing } = useSite()
  const { shareTitle, shareText, shareImage } = site.settings
  const bannerHidden = site.pages.home.hidden.includes('banner')

  // Trang chủ: mỗi phần vừa một màn hình và cuộn luôn hít trọn vào một phần (CSS trong home.css, chỉ áp dụng màn rộng).
  useEffect(() => {
    if (editing) return
    document.documentElement.classList.add('snap-home')
    return () => document.documentElement.classList.remove('snap-home')
  }, [editing])

  return (
    <main>
      <Seo fullTitle title={shareTitle} description={shareText} path="/" imageUrl={shareImage || '/assets/home/photos/hero.jpg'} />
      {preview && (
        <div className="sticky top-[72px] z-30 flex transition-[top] duration-200 [.site-body:has(.nav-up)_&]:top-0 flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-apc-gold px-6 py-3 font-bold text-ink">
          <span>{error ? `Tụi mình chưa tải được bản xem trước. ${error.message}` : 'Bạn đang xem trước nội dung nổi bật vừa chọn, chưa lưu.'}</span>
          <Link className={buttonClass('outline')} to="/admin/organization/featured-content" state={{ picked: preview }}>
            ← Quay lại quản lý
          </Link>
        </div>
      )}
      <SiteSection page="home" name="hero">
        <HeroSection>{!editing && !bannerHidden && round && <RoundBanner hero round={round} />}</HeroSection>
      </SiteSection>
      {/* Dải nằm sát đáy ảnh bìa; ảnh bìa đang ẩn hoặc đang ở khung sửa thì đứng riêng. */}
      {round && (editing || site.pages.home.hidden.includes('hero')) && (
        <SiteSection page="home" name="banner">
          <RoundBanner hero round={round} />
        </SiteSection>
      )}
      <SiteSection page="home" name="values">
        <ValuesSection />
      </SiteSection>
      <SiteSection page="home" name="activities">
        <ActivitiesSection />
      </SiteSection>
      <SiteSection page="home" name="faces">
        <FacesSection />
      </SiteSection>
      <SiteSection page="home" name="events">
        <EventsSection items={data?.events} />
      </SiteSection>
      <SiteSection page="home" name="judge">
        <JudgeSection />
      </SiteSection>
      <SiteSection page="home" name="projects">
        <ProjectsSection items={data?.projects} />
      </SiteSection>
      <SiteSection page="home" name="news">
        <NewsSection items={data?.news} />
      </SiteSection>
      <SiteSection page="home" name="join">
        <HomeJoinBand round={round} />
      </SiteSection>
    </main>
  )
}
