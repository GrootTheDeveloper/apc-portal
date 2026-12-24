import { useSyncExternalStore } from 'react'

import { insideApp } from './saveFile'

/** Chrome, Edge và Samsung Internet đưa sẵn hộp cài; các trình duyệt khác thì mình chỉ cách làm. */
type InstallEvent = Event & { prompt: () => Promise<unknown> }

let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
function set(next: InstallEvent | null) {
  offer = next
  for (const listener of listeners) listener()
}

/** Gọi ngay lúc mở web: trình duyệt chỉ đưa hộp cài một lần, thường trước khi trang kịp vẽ. */
export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    set(event as InstallEvent)
  })
  window.addEventListener('appinstalled', () => set(null))
}

/** Hộp cài của trình duyệt, chưa có thì null. */
export const useInstallOffer = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => offer,
  )

/** Mỗi hộp chỉ mở được một lần, dùng xong thì bỏ. */
export async function openInstall(event: InstallEvent) {
  set(null)
  await event.prompt()
}

/** Đang mở từ biểu tượng trên màn hình chính. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone

/** Các bước tự cài, theo trình duyệt đang dùng. */
export function installSteps(userAgent: string): string[] {
  const iPhone = /iPhone|iPad|iPod/.test(userAgent)
  return [
    ...(insideApp(userAgent) ? [`Bấm dấu ba chấm ở góc màn hình, chọn Mở bằng trình duyệt${iPhone ? ' hoặc Mở bằng Safari' : ''}.`] : []),
    ...(iPhone
      ? ['Bấm nút Chia sẻ, hình ô vuông có mũi tên chỉ lên. Chưa thấy thì bấm dấu ba chấm trước.', 'Kéo xuống rồi chọn Thêm vào MH chính.', 'Bấm Thêm.']
      : ['Bấm dấu ba chấm ở góc trình duyệt.', 'Chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.', 'Bấm Cài đặt.']),
  ]
}
