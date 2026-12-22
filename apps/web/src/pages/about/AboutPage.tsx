import { AsyncState } from '../../components/AsyncState'
import { Seo } from '../../components/Seo'
import { SiteSection } from '../../components/SiteSection'
import { useSiteContext } from '../../layouts/siteData'
import { AboutHero } from './sections/AboutHero'
import { ContactSection } from './sections/ContactSection'
import { DepartmentsSection } from './sections/DepartmentsSection'
import { ValuesSection } from './sections/ValuesSection'
import { YearSection } from './sections/YearSection'

/** Trang Giới thiệu, dữ liệu từ GET /public/about; đang xem bản nháp thì khung trang đã thay phần Thiết lập đang sửa vào. */
export function AboutPage() {
  const { about } = useSiteContext()
  const { data } = about

  return (
    <main>
      <Seo title="Giới thiệu" description={data?.description} path="/about" imageUrl="/assets/home/00-apc-logo.png" />
      <SiteSection page="about" name="hero">
        <AboutHero data={data} failed={!data && !!about.error} />
      </SiteSection>
      <SiteSection page="about" name="values">
        <ValuesSection />
      </SiteSection>
      {data ? (
        data.departments.length > 0 && (
          <SiteSection page="about" name="departments">
            <DepartmentsSection departments={data.departments} />
          </SiteSection>
        )
      ) : (
        <div className="mx-auto w-full max-w-container-max px-4 pt-10 md:px-8 lg:pt-[76px]">
          <AsyncState loading={about.loading} error={about.error} empty={false} skeleton="cards" onRetry={about.reload}>
            {null}
          </AsyncState>
        </div>
      )}
      <SiteSection page="about" name="year">
        <YearSection />
      </SiteSection>
      {data && (
        <SiteSection page="about" name="contact">
          <ContactSection data={data} />
        </SiteSection>
      )}
    </main>
  )
}
