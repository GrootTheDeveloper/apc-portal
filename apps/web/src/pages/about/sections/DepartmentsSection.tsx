import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import type { Department } from '../types'

const LOOKS = [
  { card: 'bg-apc-blue-pale', accent: 'text-[#0B4A94]', image: 'song_code', width: 371 },
  { card: 'bg-apc-red-pale', accent: 'text-apc-red-deep', image: 'lua_loa', width: 388 },
  { card: 'bg-apc-gold-pale', accent: 'text-[#6B4700]', image: 'nang_ve', width: 406 },
  { card: 'bg-[#DFE6F0]', accent: 'text-ink', image: 'nhom_daptay', width: 515 },
]
// Bốn ban quen thuộc luôn giữ màu và linh vật của mình, ban khác lấy lần lượt theo thứ tự.
const LOOK_BY_CODE: Record<string, (typeof LOOKS)[number]> = {
  'chuyen-mon': LOOKS[0]!,
  'truyen-thong': LOOKS[1]!,
  'su-kien': LOOKS[2]!,
  'nhan-su': LOOKS[3]!,
}

const sizeLabel = (count: number) => (count === 0 ? 'Đang tìm những bạn đầu tiên' : count === 1 ? '1 bạn, đang tìm thêm' : `${count} bạn`)

export function DepartmentsSection({ departments }: { departments: Department[] }) {
  return (
    <section className="px-4 pt-10 md:px-8 lg:pt-[76px]">
      <div className="mx-auto grid w-full max-w-container-max lg:grid-cols-[1fr_auto] lg:items-end">
        <h2 data-rv className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:text-[44px]">
          Mỗi ban <span className="text-apc-red">một việc</span>
        </h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2 lg:col-span-2 lg:row-start-2 lg:mt-0 lg:grid-cols-4 lg:gap-[22px]">
          {departments.map((department, index) => {
            const look = LOOK_BY_CODE[department.code] ?? LOOKS[index % LOOKS.length]!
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
                  {(department.fitFor || department.contact) && (
                    <div className="mt-[5px] text-[14.5px] leading-[1.35] lg:mt-auto lg:pt-[18px] lg:text-[15.5px] lg:leading-[1.4]">
                      {department.fitFor && <p className={`font-bold ${look.accent}`}>{department.fitFor}</p>}
                      {department.contact && <p className="mt-1 break-words">Liên hệ: {department.contact}</p>}
                    </div>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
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
