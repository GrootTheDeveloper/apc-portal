import { FacePhoto } from './FacePhoto'

type PersonCardProps = {
  fullName: string
  title: string | null
  /** câu nói, hoặc khóa */
  line?: string | null
  avatarUrl: string | null
  /** bề rộng thẻ và chiều cao khung ảnh, vd "w-[250px] [--photo:250px]" */
  className?: string
}

/** Thẻ một người như khách thấy trên web: ảnh tràn ở trên, tên, vai và một dòng trên nền mực. */
export function PersonCard({ fullName, title, line, avatarUrl, className = '' }: PersonCardProps) {
  return (
    <article aria-label={`Thẻ của ${fullName}`} className={`overflow-hidden rounded-[18px] bg-apc-blue-pale text-paper ${className}`}>
      <div className="h-[var(--photo)]">
        <FacePhoto key={avatarUrl} src={avatarUrl} sizes="250px" seed={fullName} alt={`Ảnh của ${fullName}`} eager />
      </div>
      <div className="bg-ink px-[15px] pb-[15px] pt-3">
        <p className="font-display text-[20px] font-bold leading-[1.12] [overflow-wrap:anywhere]">{fullName}</p>
        {title && <p className="mt-0.5 text-[15px] font-extrabold leading-snug text-apc-gold-soft">{title}</p>}
        {line && <p className="mt-1 text-[15px] leading-normal text-apc-blue-pale">{line}</p>}
      </div>
    </article>
  )
}
