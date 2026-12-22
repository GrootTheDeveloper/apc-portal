import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { Eyebrow } from '../../../components/Eyebrow'
import type { ProjectItem } from '../../../lib/content'
import { uploadedImage } from '../../../lib/image'

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Ba dự án nổi bật hoặc mới nhất. Đang tải, lỗi hoặc chưa có dự án công bố thì ẩn cả khối (FLOW-01, QĐ-4). */
export function ProjectsSection({ items = [] }: { items?: ProjectItem[] }) {
  const featured = items.slice(0, 3)
  const [active, setActive] = useState(0)
  const [failed, setFailed] = useState<string[]>([])
  const current = featured[active]

  if (!current) return null

  return (
    <section className="screen flex items-center overflow-hidden bg-ink px-4 py-[clamp(40px,8vh,96px)] text-paper md:px-8">
      <div className="mx-auto grid w-full max-w-container-max gap-y-6 lg:grid-cols-[0.9fr_1.1fr] lg:grid-rows-[1fr_1fr] lg:gap-x-16">
        <div className="lg:self-end">
          <Eyebrow data-rv className="text-apc-gold-soft">
            làm ra là để dùng
          </Eyebrow>
          <h2
            data-rv
            className="mt-3 font-display text-[clamp(36px,min(4.8vw,8.5vh),80px)] font-extrabold leading-[0.98] tracking-[-0.035em]"
            style={delay(60)}
          >
            Sản phẩm thật,
            <br />
            <span className="text-apc-gold">người dùng thật.</span>
          </h2>
          <p data-rv className="mt-4 max-w-[46ch] text-[clamp(16px,2.2vh,18px)] leading-relaxed text-paper/85" style={delay(120)}>
            Dự án nào cũng bắt đầu từ ý tưởng của một bạn trong CLB. Hiện tại, UMTOJ đang chấm bài cho sinh viên UMT, còn APC Portal hỗ trợ từ khâu nộp đơn đến giấy xác nhận.
          </p>
        </div>

        {/* Một khung ảnh, nút tên dự án ở trên để đổi; chưa có ảnh hoặc ảnh không mở được thì khung dòng lệnh */}
        <div data-rv="right" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center" style={delay(160)}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn dự án">
            {featured.map((project, index) => (
              <button
                key={project.slug}
                aria-pressed={index === active}
                className={`rounded-xl px-4 py-2 font-code text-[14px] font-bold transition-colors ${
                  index === active ? 'bg-apc-gold text-ink' : 'bg-paper/10 text-paper/80 hover:bg-paper/20 hover:text-paper'
                }`}
                onClick={() => setActive(index)}
                type="button"
              >
                {project.title}
              </button>
            ))}
          </div>
          <Link className="group mt-4 block" to={`/projects/${current.slug}`}>
            <div className="photo relative aspect-[16/10] bg-[#0D2A50]">
              {featured.map((project, index) =>
                project.thumbnailUrl && !failed.includes(project.slug) ? (
                  // Map fileId từ D2 thành URL public để hiển thị ảnh đúng
                  <img
                    key={project.slug}
                    alt={index === active ? `Giao diện ${project.title}` : ''}
                    className={`stage-photo absolute inset-0 h-full w-full object-cover ${index === active ? 'is-on' : ''}`}
                    height={288}
                    loading="lazy"
                    onError={() => setFailed((slugs) => [...slugs, project.slug])}
                    {...uploadedImage(`/api/public/files/${project.thumbnailUrl}`, '(min-width: 1024px) 640px, 100vw')}
                    width={512}
                  />
                ) : (
                  index === active && (
                    <p key={project.slug} className="absolute inset-0 flex flex-col justify-end p-6 font-code text-[16px] font-bold text-paper/60">
                      <span>
                        <span className="text-apc-gold">apc@umt</span>:~$ cd
                      </span>
                      <span className="truncate text-[22px] text-paper">{project.slug}/</span>
                    </p>
                  )
                ),
              )}
            </div>
            <div key={current.slug} className="fade-in mt-3.5 flex items-start justify-between gap-6 max-lg:items-end">
              <p className="line-clamp-3 max-w-[60ch] text-[clamp(16px,2.2vh,17px)] leading-relaxed text-paper/85">{current.description}</p>
              <span className="inline-flex shrink-0 items-center gap-2 font-extrabold text-apc-gold-soft underline underline-offset-4">
                Xem dự án <span className="transition-transform group-hover:translate-x-1.5">→</span>
              </span>
            </div>
          </Link>
        </div>

        <div data-rv className="lg:self-start" style={delay(240)}>
          <Link className={buttonClass('light', 'max-lg:w-full')} to="/projects">
            Xem tất cả dự án →
          </Link>
        </div>
      </div>
    </section>
  )
}
