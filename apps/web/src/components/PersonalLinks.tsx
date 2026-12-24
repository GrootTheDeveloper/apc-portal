import { linkKind } from '../lib/personalLink'
import { Icon } from './Icon'

/** Biểu tượng của trang mà link dẫn tới, cỡ theo cỡ chữ; trang lạ thì là hình mắt xích. */
export function LinkIcon({ url, className }: { url: string; className: string }) {
  const { path } = linkKind(url)
  if (!path) return <Icon name="link" className={className} />
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className={`h-[1em] w-[1em] shrink-0 ${className}`}>
      <path d={path} />
    </svg>
  )
}

type PersonalLinksProps = {
  links?: readonly string[] | undefined
  /** màu của từng viên */
  pill: string
  /** trên điện thoại, trang quen chỉ hiện biểu tượng */
  compact?: boolean
  className?: string
}

/** Hàng link cá nhân trên hồ sơ, bấm là mở ở tab mới. Không có link nào thì không vẽ. */
export function PersonalLinks({ links = [], pill, compact = false, className = '' }: PersonalLinksProps) {
  if (links.length === 0) return null
  return (
    <ul aria-label="Link" className={`flex flex-wrap gap-2 ${className}`}>
      {links.map((url) => {
        const { label, path } = linkKind(url)
        const iconOnly = compact && path
        return (
          <li key={url} className="min-w-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={`tap inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-[15px] font-extrabold leading-snug hover:underline ${iconOnly ? 'max-sm:h-10 max-sm:w-10 max-sm:justify-center max-sm:!p-0' : compact ? 'max-sm:h-10' : ''} ${pill}`}
            >
              <LinkIcon url={url} className={`text-[18px] ${iconOnly ? 'max-sm:text-[20px]' : ''}`} />
              <span className={`min-w-0 truncate ${iconOnly ? 'max-sm:sr-only' : ''}`}>{label}</span>
              <span className="sr-only"> (mở tab mới)</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}
