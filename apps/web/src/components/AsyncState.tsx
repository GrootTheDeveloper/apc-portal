import { type ReactNode, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

import type { ApiError } from '../lib/api'
import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'
import { MascotState } from './MascotState'
import { PageTitle } from './Seo'
import { Skeleton, type SkeletonShape } from './Skeleton'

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
 * Lỗi 403 hiện màn "không có quyền", 404 (gồm dữ liệu ngoài phạm vi ban, docs/02 §12) hiện "không tìm thấy".
 * Rớt mạng thì tự gọi `onRetry` khi máy có mạng lại.
 */
export function AsyncState({
  loading,
  skeleton = 'list',
  error,
  empty,
  emptyText = 'Chưa có dữ liệu.',
  emptyNote,
  emptyAction,
  filtered = false,
  refreshing,
  onRetry,
  children,
}: AsyncStateProps) {
  const offline = error?.code === 'network'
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

  if (loading) return <Skeleton shape={skeleton} />
  if (error?.status === 403 || error?.status === 404) {
    const forbidden = error.status === 403
    const title = forbidden ? 'Bạn chưa mở được phần này' : 'Không tìm thấy nội dung này'
    return (
      <>
        <PageTitle title={title} />
        <MascotState
          kind={forbidden ? 'denied' : 'search'}
          title={title}
          text={forbidden ? 'Tài khoản của bạn chưa có quyền xem nội dung ở đây.' : 'Nội dung có thể đã được gỡ, hoặc tài khoản của bạn chưa xem được.'}
          action={
            <Link className={buttonClass('outline')} to={forbidden ? '/portal' : '/'}>
              {forbidden ? 'Về Bảng tin' : 'Về trang chủ'}
            </Link>
          }
        />
      </>
    )
  }
  if (error && !error.keptData) {
    return (
      <div role="alert">
        <ErrorState error={error} offline={offline} onRetry={onRetry} />
      </div>
    )
  }
  const content = empty ? <MascotState kind={filtered ? 'search' : 'empty'} title={emptyText} text={emptyNote} action={emptyAction} /> : children
  return (
    <>
      {error && (
        <div role="alert" className="stale-note">
          <Icon name={offline ? 'wifi_off' : 'error'} className="text-[22px]" />
          <p>{offline ? 'Mạng đang chập chờn, bạn đang xem bản tải lần trước.' : `Tụi mình chưa tải được bản mới nhất. ${error.message}`}</p>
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

function ErrorState({ error, offline, onRetry }: { error: ApiError; offline: boolean; onRetry?: (() => void) | undefined }) {
  if (offline) {
    return (
      <MascotState
        kind="offline"
        title="Rớt mạng rồi"
        text="Bạn kiểm tra wifi giúp tụi mình nhé. Khi có mạng lại, trang sẽ tự tải tiếp."
        action={
          onRetry && (
            <Button type="button" variant="blue" onClick={onRetry}>
              Thử lại ngay
            </Button>
          )
        }
      />
    )
  }
  return (
    <MascotState
      kind="broken"
      title={error.status >= 500 ? 'Lỗi này do tụi mình' : 'Phần này chưa mở được'}
      text={
        // 8 ký tự đầu của mã là đủ để tìm đúng dòng log.
        error.requestId ? `Tụi mình đang sửa. Nếu bạn cần gấp, bạn nhắn fanpage kèm mã ${error.requestId.slice(0, 8)} giúp tụi mình nhé.` : error.message
      }
      action={
        onRetry && (
          <Button type="button" variant="outline" onClick={onRetry}>
            Thử lại
          </Button>
        )
      }
    />
  )
}
