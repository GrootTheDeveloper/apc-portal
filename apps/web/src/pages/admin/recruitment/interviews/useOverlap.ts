import { useState } from 'react'

import { ApiError } from '../../../../lib/api'

/**
 * Máy chủ báo trùng giờ, trùng phòng thì hỏi lại một lần. `key` là dữ liệu vừa gửi: người dùng sửa gì đó thì lời báo tự hết
 * hiệu lực và lần gửi sau được kiểm lại từ đầu.
 */
export function useOverlap(key: string) {
  const [found, setFound] = useState<{ key: string; messages: string[] } | null>(null)
  return {
    messages: found?.key === key ? found.messages : null,
    /** true nếu lỗi này là báo trùng */
    catch(error: unknown) {
      const messages = error instanceof ApiError && error.status === 409 ? error.data?.overlap : undefined
      if (!Array.isArray(messages)) return false
      setFound({ key, messages: messages.map(String) })
      return true
    },
  }
}
