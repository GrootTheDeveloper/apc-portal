import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import '../components/print.css'
import { canSave } from '../lib/saveFile'

/** Cách lấy tệp PDF từ màn in; iPhone không có mục “Lưu thành PDF”. */
export const PDF_HINT = /iPhone|iPad|iPod/.test(navigator.userAgent)
  ? 'Trong màn in, bạn bấm nút chia sẻ rồi chọn “Lưu vào Tệp” để có tệp gửi đi'
  : 'Trong hộp in, bạn chọn “Lưu thành PDF” để có tệp gửi đi'

/** Đưa qua `state` của link "Tải về": trang in mở xong là hiện luôn hộp in của trình duyệt. */
export const DOWNLOAD = { download: true } as const

/**
 * In trang đang mở, đợi ảnh và phông chữ tải xong để tờ giấy không thiếu hình. `ready` là lúc nội dung đã có trên màn; mở
 * từ link có `state={DOWNLOAD}` thì tự in một lần, tải lại trang không in nữa.
 */
export function usePrint(ready: boolean) {
  const { state, pathname, search } = useLocation()
  const navigate = useNavigate()
  const wanted = (state as { download?: unknown } | null)?.download === true
  const started = useRef(false)

  const print = useCallback(async () => {
    if (!canSave()) return
    await Promise.all([document.fonts.ready, ...[...document.querySelectorAll<HTMLImageElement>('.print-sheet img')].map((image) => image.decode().catch(() => undefined))])
    window.print()
  }, [])

  useEffect(() => {
    if (!ready || !wanted || started.current) return
    started.current = true
    void navigate({ pathname, search }, { replace: true, state: null })
    void print()
  }, [ready, wanted, print, navigate, pathname, search])

  return print
}
