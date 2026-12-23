import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { departmentLook } from '../lib/departmentLook'
import type { Department } from '../pages/about/types'

const sizeLabel = (count: number) => (count === 0 ? 'Đang tìm những bạn đầu tiên' : count === 1 ? '1 bạn, đang tìm thêm' : `${count} bạn`)

/** Lưới thẻ các ban: số bạn, việc của ban, hợp với ai. `contact` thêm dòng liên hệ. Bấm vào thì xem các gương mặt của ban. */
export function DepartmentCards({ departments, contact = false, className = '' }: { departments: Department[]; contact?: boolean; className?: string }) {
  return (
    <ul className={`mt-4 grid gap-3 md:grid-cols-2 lg:mt-0 lg:grid-cols-4 lg:gap-[22px] ${className}`}>
      {departments.map((department, index) => {
        const look = departmentLook(department.code, index)
        return (
          <li key={department.id} data-rv className="lg:pt-[100px]" style={{ '--d': `${(index % 4) * 80}ms` } as CSSProperties}>
            <Link
              to={`/people?ban=${encodeURIComponent(department.code)}`}
              className={`group relative flex h-full min-h-[132px] flex-col rounded-[20px] py-[18px] pl-[18px] pr-[130px] lg:min-h-[270px] lg:px-[22px] lg:pb-[22px] lg:pt-[106px] ${look.card}`}
            >
              <img
                alt=""
                loading="lazy"
                src={`/assets/mascot/${look.image}.webp`}
                width={look.width}
                height={380}
                className="absolute bottom-0 right-2 h-32 w-auto max-w-[116px] object-contain object-bottom transition-[translate] duration-500 group-hover:-translate-y-1.5 lg:-top-[92px] lg:bottom-auto lg:right-3 lg:h-[186px] lg:max-w-[206px] lg:object-center"
              />
              <h3 className="font-display text-[27px] font-extrabold leading-[1.05] lg:text-[33px]">{department.name}</h3>
              <p className={`text-[15px] font-extrabold lg:text-[16px] ${look.accent}`}>{sizeLabel(department.memberCount)}</p>
              {department.description && <p className="mt-1.5 text-[15.5px] leading-[1.4] lg:mt-2 lg:text-[16.5px] lg:leading-[1.45]">{department.description}</p>}
              {(department.fitFor || (contact && department.contact)) && (
                <div className="mt-[5px] text-[14.5px] leading-[1.35] lg:mt-auto lg:pt-[18px] lg:text-[15.5px] lg:leading-[1.4]">
                  {department.fitFor && <p className={`font-bold ${look.accent}`}>{department.fitFor}</p>}
                  {contact && department.contact && <p className="mt-1 break-words">Liên hệ: {department.contact}</p>}
                </div>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
