/** Bốn nhóm năm ký tự, khớp `generateTemporaryPassword` của API. */
const TEMPORARY_PASSWORD = /(?:^|[^\w-])([a-zA-Z2-9]{5}(?:-[a-zA-Z2-9]{5}){3})(?![\w-])/

/** Zalo trên điện thoại chỉ chép được cả tin: lọc ra mật khẩu tạm và email trong tin vừa dán. Mật khẩu tự gõ thì trả về null. */
export function readMessage(text: string): { password: string; email: string | undefined } | null {
  const password = TEMPORARY_PASSWORD.exec(text)?.[1]
  if (!password || !/[\s.]/.test(text)) return null
  return { password, email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(text)?.[0] }
}
