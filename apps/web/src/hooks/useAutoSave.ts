import { useContext, useEffect, useRef, useState } from 'react'

import { ApiError } from '../lib/api'
import { UnsavedContext, useUnsavedCheck } from './useUnsaved'

export type AutoSave = {
  /** lần lưu gần nhất kể từ khi mở trang */
  savedAt: Date | null
  saving: boolean
  /** còn thay đổi chưa lưu */
  dirty: boolean
  error: ApiError | null
  /** lưu ngay phần còn lại, không lưu được thì ném lỗi; gọi trước khi đưa ra ngoài */
  flush: () => Promise<void>
  /** nhận `value` làm bản đã lưu, vd khi trang đổi ô nhập theo bản của người khác */
  accept: (value: unknown) => void
}

/** Rớt mạng, quá hạn hoặc máy chủ đang thay bản mới: chưa biết đã lưu chưa, thử lại được. */
const noAnswer = (error: unknown) => error instanceof ApiError && ['network', 'timeout'].includes(error.code)

/**
 * Tự lưu nháp của trang soạn: ngừng sửa 1 giây thì lưu, mỗi lúc chỉ một lần gửi, đang gửi mà sửa tiếp thì lưu thêm lần nữa.
 * Người khác vừa sửa (409) thì dừng hẳn, chờ tải lại trang; mất mạng thì có mạng lại là lưu tiếp. Sai ô (422) thì trang tự gắn
 * `fieldErrors(save.error)` vào đúng ô. Rời trang khi chưa kịp lưu thì hộp hỏi có nút Lưu nháp.
 *   const save = useAutoSave(form, async (value) => {
 *     const saved = await api<Post>(`/admin/content/posts/${id}`, { method: 'PATCH', body: { ...value, updatedAt: updatedAt.current } })
 *     updatedAt.current = saved.updatedAt
 *   }, form.title !== '')
 * `value` lúc mở trang coi như đã lưu. `ready` là false khi chưa đủ ô bắt buộc để lưu.
 */
export function useAutoSave<T>(value: T, save: (value: T) => Promise<unknown>, ready = true): AutoSave {
  const key = JSON.stringify(value)
  const [saved, setSaved] = useState<{ key: string; at: Date | null }>({ key, at: null })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const latest = useRef({ value, key, save })
  useEffect(() => {
    latest.current = { value, key, save }
  })
  const savedKey = useRef(key)
  const running = useRef<Promise<void> | null>(null)
  /** bản gửi đi mà không thấy trả lời: máy chủ có thể đã lưu, nên gửi lại đúng bản đó trước rồi mới tới bản mới */
  const unsure = useRef<typeof latest.current | null>(null)

  async function run() {
    setSaving(true)
    setError(null)
    try {
      while (unsure.current || latest.current.key !== savedKey.current) {
        const again = unsure.current
        const current = again ?? latest.current
        unsure.current = null
        try {
          await current.save(current.value)
        } catch (caught) {
          if (noAnswer(caught)) unsure.current = current
          // Bản cũ bị từ chối thì thôi, còn bản đang hiện trên màn.
          else if (again) continue
          throw caught
        }
        savedKey.current = current.key
        setSaved({ key: current.key, at: new Date() })
      }
    } catch (caught) {
      const failure = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setError(failure)
      throw failure
    } finally {
      setSaving(false)
    }
  }
  function flush() {
    running.current ??= run().finally(() => {
      running.current = null
    })
    return running.current
  }

  function accept(next: unknown) {
    savedKey.current = JSON.stringify(next)
    unsure.current = null
    setSaved({ key: savedKey.current, at: null })
    setError(null)
  }

  const dirty = key !== saved.key
  const stale = error?.status === 409
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => {
    if (!dirty || !ready || stale) return
    // Lỗi đã nằm ở `error`; sửa tiếp hoặc bấm Thử lại thì lưu lại.
    const timer = setTimeout(() => void flushRef.current().catch(() => {}), 1000)
    return () => clearTimeout(timer)
  }, [dirty, key, ready, stale])

  // So thẳng với bản vừa lưu, không chờ vẽ lại: `await flush()` rồi chuyển trang ngay thì không bị hỏi.
  useUnsavedCheck(
    useContext(UnsavedContext),
    () => latest.current.key !== savedKey.current,
    () => (ready && !stale ? flush : undefined),
  )

  const waiting = ready && noAnswer(error)
  useEffect(() => {
    if (!waiting) return
    const again = () => void flushRef.current().catch(() => {})
    window.addEventListener('online', again)
    // Sóng yếu thì máy vẫn tưởng còn mạng nên không có sự kiện `online`: cứ 10 giây tự thử lại.
    const timer = setInterval(again, 10_000)
    return () => {
      window.removeEventListener('online', again)
      clearInterval(timer)
    }
  }, [waiting])

  return { savedAt: saved.at, saving, dirty, error, flush, accept }
}
