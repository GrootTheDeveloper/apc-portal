import { Link } from 'react-router-dom'

import type { ProjectItem } from '../lib/content'
import { uploadedImage } from '../lib/image'
import { projectImage, STAGES } from '../lib/project'
import { FacePhoto } from './FacePhoto'

/** Thẻ dự án: ảnh chụp sản phẩm hoặc linh vật, nhãn tình trạng, tên, một câu và nhóm làm. Cả thẻ là một link. */
export function ProjectCard({ item, linkState }: { item: ProjectItem; linkState?: { from: string } }) {
  const { label, chip, field, mascot } = STAGES[item.stage]
  const image = projectImage(item.thumbnailUrl)
  const people = item.memberCount ?? 0
  return (
    <Link to={`/projects/${item.slug}`} state={linkState} className="news-card block min-w-0">
      <div className={`relative h-[200px] overflow-hidden rounded-[20px] md:h-[250px] ${image ? 'bg-apc-blue-pale px-[9%] pt-7 md:pt-[52px]' : `grid place-items-center ${field}`}`}>
        {image ? (
          <img alt="" loading="lazy" width={400} height={250} {...uploadedImage(image, '(min-width: 1024px) 400px, (min-width: 768px) 50vw, 100vw')} className="h-full w-full rounded-t-xl object-cover object-top" />
        ) : (
          <img alt="" loading="lazy" src={`/assets/mascot/${mascot.file}.webp`} width={mascot.width} height={mascot.height} className="h-[180px] w-auto md:h-[225px]" />
        )}
        <span className={`absolute left-3.5 top-3.5 rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold ${chip}`}>{label}</span>
      </div>
      <h3 className="mb-1 mt-[15px] font-display text-[28px] font-extrabold leading-[1.05] [overflow-wrap:anywhere]">{item.title}</h3>
      <p className="line-clamp-3 text-[16.5px]">{item.summary}</p>
      {people > 0 && (
        <div className="mt-3 flex items-center gap-2.5 text-[15px] text-muted">
          <span aria-hidden className="flex">
            {Array.from({ length: Math.min(5, people) }, (_, index) => (
              <span key={index} className="-ml-[9px] h-[38px] w-[38px] shrink-0 overflow-hidden rounded-full bg-apc-blue-pale ring-[3px] ring-paper first:ml-0">
                <FacePhoto src={item.faces?.[index] ?? null} sizes="38px" seed={index} />
              </span>
            ))}
          </span>
          {people === 1 ? '1 bạn đang làm' : `${people} bạn cùng làm`}
        </div>
      )}
    </Link>
  )
}
