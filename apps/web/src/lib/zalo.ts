/** Link mở khung chat Zalo của một số di động Việt Nam ("0900 000 180", "+84 900..."); số không đúng dạng thì null. */
export function zaloLink(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^84/, '0')
  return /^0\d{9}$/.test(digits) ? `https://zalo.me/${digits}` : null
}

/** Chép chữ vào bộ nhớ tạm; trình duyệt không cho (trang http, chưa cấp quyền) thì trả false để nơi gọi chỉ cách chép tay. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
