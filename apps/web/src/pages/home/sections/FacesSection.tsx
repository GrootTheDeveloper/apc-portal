import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { Eyebrow } from '../../../components/Eyebrow'
import { useApi } from '../../../hooks/useApi'

type Face = { fullName: string; department: string | null; shareCode: string; avatarUrl: string }

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Gương mặt APC: chỉ người đã bật công khai tên và ảnh. Chưa có ai (hoặc đang tải/lỗi) thì ẩn hẳn mục. */
export function FacesSection() {
  const { data } = useApi<{ items: Face[] }>('/public/members/featured')
  const items = data?.items ?? []
  if (items.length === 0) return null

  return (
    <section id="faces" className="bg-soft px-6 py-section-padding">
      <div className="mx-auto max-w-container-max">
        <Eyebrow className="text-apc-blue" data-rv>
          gương mặt APC
        </Eyebrow>
        <h2 className="mt-2 font-display text-[clamp(30px,3.4vw,48px)] font-extrabold leading-none tracking-[-0.03em]" data-rv>
          Những bạn đang code cùng tụi mình
        </h2>
        <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
          {items.map((face, index) => (
            <li key={face.shareCode} data-rv style={delay(index * 60)}>
              <Link
                className="flex flex-col items-center gap-2 rounded-2xl bg-paper p-4 text-center transition-transform hover:-translate-y-1"
                to={`/m/${face.shareCode}`}
              >
                <img alt="" className="h-20 w-20 rounded-full bg-soft object-cover" loading="lazy" src={face.avatarUrl} />
                <span className="font-display text-[16px] font-extrabold leading-tight">{face.fullName}</span>
                {face.department && <span className="text-[14px] text-muted">{face.department}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
