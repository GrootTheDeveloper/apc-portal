import { showToast } from '../hooks/useToast'

/** Khung web của Zalo, Messenger, Instagram: không có hộp in, không tải được tệp vừa tạo. */
export const insideApp = (userAgent: string) =>
  /; wv\)|FB_IAB|FBA[NV]|Instagram|Zalo/i.test(userAgent) || (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent))

/** Có tải tệp hay in được không; không được thì báo luôn cách mở bằng trình duyệt. */
export function canSave(): boolean {
  // Web đã thêm vào màn hình chính của iPhone cũng không ghi "Safari" nhưng tải được.
  if ((navigator as { standalone?: boolean }).standalone || !insideApp(navigator.userAgent)) return true
  showToast('Ứng dụng bạn đang dùng chưa cho tải về. Bạn bấm dấu ba chấm ở góc màn hình, chọn Mở bằng trình duyệt rồi thử lại nhé.')
  return false
}

/** Tải một tệp vừa tạo về máy, trả về có tải được không. */
export function saveFile(content: Blob, name: string): boolean {
  if (!canSave()) return false
  const url = URL.createObjectURL(content)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  // Safari đọc tệp sau cú bấm một nhịp.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
