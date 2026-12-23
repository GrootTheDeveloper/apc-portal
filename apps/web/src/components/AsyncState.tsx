import { type ReactNode, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

import { type ApiError, isOffline, isUpdating } from '../lib/api'
import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { DeniedState } from './DeniedState'
import { AskFanpage } from './FanpageButton'
import { Icon } from './Icon'
import { MascotState } from './MascotState'
import { PageTitle } from './Seo'
import { Skeleton, type SkeletonShape } from './Skeleton'
import { WaitState } from './WaitState'

type AsyncStateProps = {
  loading: boolean
  /** hình khung mờ lúc tải lần đầu: danh sách (mặc định), lưới thẻ, trang một đối tượng */
  skeleton?: SkeletonShape
  error?: ApiError | undefined
  empty: boolean
  emptyText?: string
  /** câu thứ hai khi trống: vì sao trống, đang lọc gì, làm gì tiếp */
  emptyNote?: string | undefined
  emptyAction?: ReactNode
  /** đang tìm hoặc lọc: trống nghĩa là tìm không ra, không phải chưa có gì */
  filtered?: boolean
  /** danh sách giữ dữ liệu cũ khi đổi bộ lọc, đổi trang (`keepPrevious`): truyền `refreshing` để làm mờ trong lúc chờ */
  refreshing?: boolean
  /** chỗ nhúng nhỏ trong form, trong thẻ: mỗi trạng thái chỉ là một dòng chữ */
  compact?: boolean
  onRetry?: () => void
  children: ReactNode
}

/**
 * Đủ 4 trạng thái cho mọi trang (AGENTS.md): đang tải / lỗi / rỗng / có dữ liệu.
 *   const news = useApi<Page<NewsItem>>('/public/news')
 *   <AsyncState loading={news.loading} error={news.error} empty={news.data?.items.length === 0}
 *               emptyText="Chưa có tin tức nào" onRetry={news.reload}>
 *     {news.data?.items.map(...)}
 *   </AsyncState>
 * Lỗi khi tải lại mà dữ liệu cũ vẫn còn (`error.keptData`) hiện thành một dòng phía trên, không xóa nội dung đang xem.
 * Lỗi 403 hiện màn "không vào được", 404 (gồm dữ liệu ngoài phạm vi ban, docs/02 §12) hiện "không tìm thấy", 429 nói còn phải
 * chờ bao lâu, 502 tới 504 là máy chủ đang thay bản mới.
 * Rớt mạng thì tự gọi `onRetry` khi máy có mạng lại.
 */
export function AsyncState({
  loading,
  skeleton = 'list',
  error,
  empty,
  emptyText = 'Phần này chưa có gì để xem.',
  emptyNote,
  emptyAction,
  filtered = false,
  refreshing,
  compact = false,
  onRetry,
  children,
}: AsyncStateProps) {
  const offline = isOffline(error)
  const retry = useRef(onRetry)
  useEffect(() => {
    retry.current = onRetry
  })
  useEffect(() => {
    if (!offline) return
    const handler = () => retry.current?.()
    window.addEventListener('online', handler)
    return () => window.removeEventListener('online', handler)
  }, [offline])

  if (compact && (loading || empty || (error && !error.keptData))) return <CompactState loading={loading} error={error} text={emptyText} onRetry={onRetry} />
  if (loading) return <Skeleton shape={skeleton} />
  if (error?.status === 403) return <DeniedState />
  if (error?.status === 404) {
    const title = 'Không tìm thấy nội dung này'
    return (
      <>
        <PageTitle title={title} />
        <MascotState
          kind="search"
          title={title}
          text="Nội dung có thể đã được gỡ, hoặc tài khoản của bạn chưa xem được."
          action={
            <Link className={buttonClass('outline')} to="/">
              Về trang chủ
            </Link>
          }
        />
      </>
    )
  }
  if (error && !error.keptData) {
    return (
      <div role="alert">
        <ErrorState error={error} onRetry={onRetry} />
      </div>
    )
  }
  // Câu này là tiêu đề nên không có dấu chấm cuối.
  const content = empty ? <MascotState kind={filtered ? 'search' : 'empty'} title={emptyText.replace(/\.$/, '')} text={emptyNote} action={emptyAction} /> : children
  return (
    <>
      {error && (
        <div role="alert" className="stale-note">
          <Icon name={offline ? 'wifi_off' : 'error'} className="text-[22px]" />
          <p>{offline ? 'Mạng đang chập chờn, bạn đang xem bản tải lần trước.' : isUpdating(error) ? 'Tụi mình đang thay bản mới, bạn đang xem bản tải lần trước.' : `Tụi mình chưa tải được bản mới nhất. ${error.message}`}</p>
          {onRetry && (
            <button type="button" onClick={onRetry}>
              Thử lại
            </button>
          )}
        </div>
      )}
      {refreshing === undefined ? (
        content
      ) : (
        // Trễ 150ms mới mờ: mạng nhanh thì danh sách đổi luôn, không chớp.
        <div data-list aria-busy={refreshing} className={`scroll-mt-20 ${refreshing ? 'opacity-60 transition-opacity delay-150' : ''}`}>
          {content}
        </div>
      )}
    </>
  )
}

function CompactState({ loading, error, text, onRetry }: { loading: boolean; error: ApiError | undefined; text: string; onRetry?: (() => void) | undefined }) {
  if (!error || loading)
    return (
      <p role="status" className="py-1 text-muted">
        {loading ? 'Đang tải…' : text}
      </p>
    )
  return (
    <p role="alert" className="py-1 font-bold text-apc-red-deep">
      {error.message}{' '}
      {onRetry && (
        <button type="button" className="underline" onClick={onRetry}>
          Thử lại
        </button>
      )}
    </p>
  )
}

function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: (() => void) | undefined }) {
  const retry = (label: string, variant: 'blue' | 'outline' | 'text') =>
    onRetry && (
      <Button type="button" variant={variant} onClick={onRetry}>
        {variant === 'outline' && <Icon name="refresh" className="text-[20px]" />}
        {label}
      </Button>
    )
  if (isOffline(error))
    return <MascotState kind="offline" title="Rớt mạng rồi" text="Bạn kiểm tra wifi giúp tụi mình nhé. Khi có mạng lại, trang sẽ tự tải tiếp." action={retry('Thử lại ngay', 'blue')} />
  if (isUpdating(error)) return <MascotState kind="updating" title="Tụi mình đang sửa nhà" text="Vé và đơn của bạn vẫn còn nguyên. Bạn quay lại sau vài phút nhé." action={retry('Thử lại', 'outline')} />
  if (error.status === 429) return <WaitState seconds={error.retryAfter} text={error.message} action={retry('Thử lại', 'text')} />
  if (error.status >= 500)
    return (
      <MascotState
        kind="broken"
        title="Lỗi này do tụi mình"
        text={
          // 8 ký tự đầu của mã là đủ để tìm đúng dòng log.
          `Tụi mình đang sửa. Nếu bạn cần gấp, bạn nhắn fanpage${error.requestId ? ` kèm mã ${error.requestId.slice(0, 8)}` : ''} giúp tụi mình nhé.`
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {retry('Thử lại', 'text')}
            <AskFanpage />
          </div>
        }
      />
    )
  return <MascotState kind="broken" title="Phần này chưa mở được" text={error.message} action={retry('Thử lại', 'outline')} />
}
