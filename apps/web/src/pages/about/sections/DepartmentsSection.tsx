import { Link } from 'react-router-dom'

import { DepartmentCards } from '../../../components/DepartmentCards'
import { useSiteText } from '../../../hooks/useSite'
import type { Department } from '../types'

export function DepartmentsSection({ departments }: { departments: Department[] }) {
  const t = useSiteText('about')
  return (
    <section className="px-4 pt-10 md:px-8 lg:pt-[76px]">
      <div className="mx-auto grid w-full max-w-container-max lg:grid-cols-[1fr_auto] lg:items-end">
        <h2 data-rv className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:text-[44px]">
          {t('departments.title')} <span className="text-apc-red">{t('departments.mark')}</span>
        </h2>
        <DepartmentCards departments={departments} contact className="lg:col-span-2 lg:row-start-2" />
        <Link
          data-rv
          className="mt-2 inline-flex min-h-11 items-center justify-self-start text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep lg:col-start-2 lg:row-start-1 lg:mt-0"
          to="/people"
        >
          Xem mọi gương mặt →
        </Link>
      </div>
    </section>
  )
}
