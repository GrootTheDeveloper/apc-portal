import { useEffect, useRef } from 'react'

import { anyUnsaved } from './useUnsaved'

const CHECK_EVERY = 10 * 60_000
const mainScript = (page: Document) => page.querySelector('script[type="module"][src]')?.getAttribute('src')

/**
 * Ứng dụng trên điện thoại có khi mở suốt mấy ngày. Mỗi lần quay lại thì hỏi máy chủ đã có bản mới chưa; có rồi thì lần sang
 * trang kế tiếp sẽ tải lại cả trang. Không tải lại giữa lúc đang đọc hay đang viết dở.
 */
export function useFreshVersion(pathname: string) {
  const outdated = useRef(false)

  useEffect(() => {
    let checkedAt = Date.now()
    async function check() {
      if (document.visibilityState !== 'visible' || outdated.current || Date.now() - checkedAt < CHECK_EVERY) return
      checkedAt = Date.now()
      try {
        const response = await fetch('/index.html', { cache: 'no-cache' })
        if (!response.ok) return
        const latest = mainScript(new DOMParser().parseFromString(await response.text(), 'text/html'))
        outdated.current = !!latest && latest !== mainScript(document)
      } catch {
        // Mất mạng: lần quay lại sau hỏi tiếp.
      }
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  useEffect(() => {
    if (outdated.current && !anyUnsaved()) window.location.reload()
  }, [pathname])
}
