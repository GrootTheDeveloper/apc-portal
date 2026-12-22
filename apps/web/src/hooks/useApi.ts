import { createContext, useContext, useEffect, useState } from 'react'

import { api, ApiError, type ApiOptions } from '../lib/api'

type Result<T> = { key: string | null; source: string | null; data?: T; error?: ApiError }

/** Đổi số này thì mọi `useApi` bên trong tải lại, vẫn giữ dữ liệu đang hiện (AdminListShell dùng khi đóng modal vừa ghi dữ liệu). */
export const RefreshContext = createContext(0)

/**
 * Tải dữ liệu cho một trang. Đổi `path` hoặc `options` là tự tải lại; `reload()` cho nút "Thử lại" và sau khi ghi dữ liệu.
 *   const news = useApi<Page<NewsItem>>(`/public/news?page=${page}`, undefined, { keepPrevious: true })
 *   const apps = useApi<Page<ApplicationListItem>>(`/admin/recruitment/${id}/applications/search`, { method: 'POST', body })
 * Truyền `null` khi chưa đủ điều kiện gọi (vd chưa có slug).
 *
 * `reload()` giữ `data` cũ và chỉ bật `refreshing`, nên component con KHÔNG bị dựng lại: form lấy giá trị đầu từ `data`
 * phải tự đặt `key` theo dữ liệu. Tải lại lỗi thì `error` có kèm `data` cũ và `error.keptData`, AsyncState hiện cả hai
 * (403, 404 là mất quyền xem nên bỏ luôn dữ liệu cũ).
 * `keepPrevious`: giữ dữ liệu cũ cả khi đổi `path` (danh sách đổi bộ lọc, đổi trang). Không dùng cho trang chi tiết.
 */
export function useApi<T>(path: string | null, options?: ApiOptions, { keepPrevious = false }: { keepPrevious?: boolean } = {}) {
  const refresh = useContext(RefreshContext)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T>>({ key: null, source: null })
  const optionsKey = options ? `${options.method ?? ''}:${JSON.stringify(options.body ?? '')}` : ''
  const source = path === null ? null : `${path}:${optionsKey}`
  const key = source === null ? null : `${refresh}.${attempt}:${source}`

  useEffect(() => {
    if (path === null || key === null) return
    let cancelled = false
    api<T>(path, options).then(
      (data) => !cancelled && setResult({ key, source, data }),
      (caught: unknown) => {
        if (cancelled) return
        const error = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa tải được phần này. Bạn thử lại giúp nhé.')
        setResult((previous) => {
          error.keptData = previous.source === source && previous.data !== undefined && error.status !== 403 && error.status !== 404
          return { key, source, error, ...(error.keptData ? { data: previous.data } : {}) }
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [path, key, source, options])

  // Đang tải = kết quả hiện có chưa phải của lần gọi mới nhất.
  const pending = key !== null && result.key !== key
  const kept = result.data !== undefined && (result.source === source || keepPrevious)
  return {
    data: pending && !kept ? undefined : result.data,
    error: pending ? undefined : result.error,
    loading: pending && !kept,
    refreshing: pending && kept,
    reload: () => setAttempt((count) => count + 1),
  }
}
