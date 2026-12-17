import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { ApiError } from '../lib/api'
import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { StatusScreen } from './StatusScreen'

type AsyncStateProps = {
  loading: boolean
  error?: ApiError | undefined
  empty: boolean
  emptyText?: string
  emptyAction?: ReactNode
  onRetry?: () => void
  children: ReactNode
}

/**
 * Đủ 4 trạng thái cho mọi trang (AGENTS.md): đang tải / lỗi / rỗng / có dữ liệu.
 *   const news = useApi<Page<NewsItem>>('/public/news')
 *   <AsyncState loading={news.loading} error={news.error} empty={news.data?.items.length === 0}
 *               emptyText="Chưa có tin tức nào." onRetry={news.reload}>
 *     {news.data?.items.map(...)}
 *   </AsyncState>
 * Lỗi 403 hiện màn "không có quyền", 404 (gồm dữ liệu ngoài phạm vi ban, docs/02 §12) hiện "không tìm thấy".
 */
export function AsyncState({
  loading,
  error,
  empty,
  emptyText = 'Chưa có dữ liệu.',
  emptyAction,
  onRetry,
  children,
}: AsyncStateProps) {
  if (loading) {
    return (
      <p role="status" className="state-box py-20 text-center font-code text-[16px] font-bold text-muted">
        đang tải
        <span aria-hidden className="caret" />
      </p>
    )
  }
  if (error?.status === 403 || error?.status === 404) {
    const forbidden = error.status === 403
    return (
      <StatusScreen
        inline
        code={forbidden ? '403' : '404'}
        title={forbidden ? 'Không có quyền truy cập' : 'Không tìm thấy'}
        text={forbidden ? 'Tài khoản của bạn không có quyền xem nội dung này.' : 'Nội dung không tồn tại hoặc bạn không có quyền xem.'}
        action={
          <Link className={buttonClass('outline')} to={forbidden ? '/portal' : '/'}>
            {forbidden ? 'Về trang thành viên' : 'Về trang chủ'}
          </Link>
        }
      />
    )
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-5 state-box py-20 text-center">
        <p className="font-code text-[14px] font-bold text-apc-red">{'// lỗi'}</p>
        {/* Lỗi 500: message đã có "Mã tham chiếu: …"; mã 32 ký tự không có chỗ ngắt nên cho xuống dòng giữa chừng. */}
        <p className="max-w-[48ch] state-text font-display text-[clamp(22px,2.4vw,30px)] font-bold leading-tight [overflow-wrap:anywhere]">{error.message}</p>
        {error.requestId && <p className="max-w-[48ch] text-muted">Gửi mã này cho Ban Chủ nhiệm để được hỗ trợ.</p>}
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Thử lại
          </Button>
        )}
      </div>
    )
  }
  if (empty) {
    if (emptyAction) {
      return (
        <div className="flex flex-col items-center gap-5 state-box py-20 text-center">
          <p className="state-text font-display text-[clamp(22px,2.4vw,30px)] font-bold leading-tight text-muted">{emptyText}</p>
          {emptyAction}
        </div>
      )
    }
    return <p className="state-box py-20 text-center state-text font-display text-[clamp(22px,2.4vw,30px)] font-bold leading-tight text-muted">{emptyText}</p>
  }
  return <>{children}</>
}
