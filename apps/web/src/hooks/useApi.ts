import { createContext, useContext, useEffect, useState } from 'react'

import { api, ApiError, type ApiOptions, writeCount } from '../lib/api'

type Result<T> = { key: string | null; source: string | null; data?: T; error?: ApiError }

/**
 * Dữ liệu trang khách và các danh sách của portal đã tải trong lần mở web này: quay lại trang cũ thì hiện
 * ngay rồi mới tải bản mới. `at` là số lần ghi lúc bắt đầu tải: vừa giữ chỗ, vừa sửa ban thì bản nhớ đã cũ, phải chờ bản mới.
 */
const seen = new Map<string, { data: unknown; at: number }>()
const SEEN_MAX = 60
/** Trang chỉ để đọc. Form lấy giá trị đầu từ dữ liệu (hồ sơ, đồng ý…) thì luôn chờ bản mới nên không có ở đây. */
const PORTAL_LISTS = /^\/portal\/(feed\?|members\?|members\/skills|events\?|documents\?|announcements\?|department|me\/(home|journey))/
/** Đổi người đăng nhập thì bỏ hết. */
export const forgetSeen = () => seen.clear()
function remember(source: string, data: unknown, at: number) {
  if (!source.startsWith('/public/') && !PORTAL_LISTS.test(source)) return
  seen.delete(source)
  seen.set(source, { data, at })
  if (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value!)
}
function recall<T>(source: string): T | undefined {
  const kept = seen.get(source)
  return kept?.at === writeCount() ? (kept.data as T) : undefined
}

/** Lượt GET đang chờ trả lời: khung và trang cùng cần một địa chỉ thì chung một lượt gọi. */
const asking = new Map<string, Promise<unknown>>()
function ask<T>(path: string, options: ApiOptions | undefined, at: number): Promise<T> {
  if (options) return api<T>(path, options)
  const key = `${at}:${path}`
  let answer = asking.get(key)
  if (!answer) {
    answer = api(path).finally(() => asking.delete(key))
    asking.set(key, answer)
  }
  return answer as Promise<T>
}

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
    const at = writeCount()
    ask<T>(path, options, at).then(
      (data) => {
        if (source !== null) remember(source, data, at)
        if (!cancelled) setResult({ key, source, data })
      },
      (caught: unknown) => {
        if (source !== null && caught instanceof ApiError && (caught.status === 403 || caught.status === 404)) seen.delete(source)
        if (cancelled) return
        const error = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa tải được phần này. Bạn thử lại giúp nhé.')
        setResult((previous) => {
          const old = previous.source === source ? previous.data : source === null ? undefined : recall<T>(source)
          error.keptData = old !== undefined && error.status !== 403 && error.status !== 404
          return { key, source, error, ...(error.keptData ? { data: old } : {}) }
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [path, key, source, options])

  // Đang tải = kết quả hiện có chưa phải của lần gọi mới nhất.
  const pending = key !== null && result.key !== key
  const cached = pending && source !== null && result.source !== source ? recall<T>(source) : undefined
  const data = cached ?? result.data
  const kept = cached !== undefined || (result.data !== undefined && (result.source === source || keepPrevious))
  return {
    data: pending && !kept ? undefined : data,
    error: pending ? undefined : result.error,
    loading: pending && !kept,
    refreshing: pending && kept,
    reload: () => setAttempt((count) => count + 1),
  }
}
