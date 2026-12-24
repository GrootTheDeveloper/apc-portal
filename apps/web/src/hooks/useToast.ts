import { useSyncExternalStore } from 'react'

export type Toast = { id: number; text: string; action?: ToastAction | undefined }
export type ToastAction = { label: string; onClick: () => void }

let current: Toast | null = null
let count = 0
const listeners = new Set<() => void>()

function set(next: Toast | null) {
  current = next
  for (const listener of listeners) listener()
}

/** Gọi ở chỗ không phải component; trong component thì dùng `useToast`. */
export function showToast(text: string, action?: ToastAction) {
  count += 1
  set({ id: count, text, action })
}

/**
 * Báo làm xong ở cuối màn, tự ẩn sau vài giây tùy câu dài ngắn, có nút phụ thì lâu hơn; bấm dấu X để tắt ngay. Lời mới thay lời cũ.
 *   const toast = useToast()
 *   toast('Đã cất bài viết', { label: 'Hoàn tác', onClick: restore })
 * Gọi sau khi hộp thoại đã đóng: hộp đang mở thì lời báo vẫn hiện nhưng nút phụ không bấm được.
 */
export const useToast = () => showToast

/** Dành cho `<Toaster>`. */
export const useCurrentToast = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
export const hideToast = () => set(null)
