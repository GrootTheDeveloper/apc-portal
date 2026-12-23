import { z } from 'zod'

import { COMMON_PASSWORDS, flattenPassword } from './common-passwords.js'

// Quy tắc mật khẩu mới (SEC-11, FLOW-09 bước 4): 8–128 ký tự, cho phép khoảng trắng và tiếng Việt,
// không bắt buộc trộn loại ký tự. Từ chối mật khẩu phổ biến (common-passwords.txt) và mật khẩu chứa email hay tên đăng nhập.
// Trùng mật khẩu tạm / mật khẩu hiện tại cần so với hash nên kiểm ở service (`samePasswordIssue`).

/**
 * Chuẩn hóa Unicode NFC trước khi băm hoặc so khớp: "ệ" gõ dựng sẵn hay tổ hợp (e + dấu) đều thành một dạng,
 * nên người dùng không bị báo sai mật khẩu chỉ vì đổi bàn phím/hệ điều hành. Dùng ở đăng nhập, kích hoạt, đổi mật khẩu.
 */
export const normalizePassword = (password: string) => password.normalize('NFC')

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

/** Mật khẩu người dùng gửi lên, đã chuẩn hóa NFC (dùng trong mọi schema có mật khẩu). */
export const passwordString = (max: number) => z.string().transform(normalizePassword).pipe(z.string().max(max))

// Tên đăng nhập ngắn hơn mức này chỉ bị chặn khi mật khẩu trùng hẳn; từ mức này thì chặn cả khi mật khẩu chứa nó.
const USERNAME_CONTAINS_MIN = 4

/** Các điều kiện mật khẩu mới chưa đạt, mỗi điều kiện một câu tiếng Việt (rỗng = đạt). */
export function passwordProblems(password: string, ...names: string[]): string[] {
  const problems: string[] = []
  // Đếm theo ký tự (code point) để chữ có dấu, emoji không bị tính thành 2.
  const length = [...password.normalize('NFC')].length
  if (length < PASSWORD_MIN) problems.push(`Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự, bạn thêm vài chữ nữa nhé.`)
  if (length > PASSWORD_MAX) problems.push(`Mật khẩu tối đa ${PASSWORD_MAX} ký tự, bạn rút gọn lại nhé.`)

  const flat = flattenPassword(password)
  if (/^(.{1,4})\1+$/u.test(flat) || COMMON_PASSWORDS.has(flat)) {
    problems.push('Mật khẩu này khá phổ biến nên dễ bị đoán. Bạn thử một câu của riêng mình nhé.')
  }
  const guessable = names
    .map(flattenPassword)
    .some((name) => name && (flat === name || ([...name].length >= USERNAME_CONTAINS_MIN && flat.includes(name))))
  if (guessable) problems.push('Mật khẩu có chứa email hoặc tên đăng nhập của bạn nên dễ bị đoán. Bạn chọn câu khác nhé.')
  return problems
}

/** Phần trước @ của email, kèm từng khúc dài như MSSV: mật khẩu chứa MSSV thì ai cũng đoán được. */
function emailNames(email: string): string[] {
  const local = email.split('@')[0] ?? ''
  return [local, ...local.split('.').filter((part) => /^\d{6,}$/.test(part))]
}

/** Body đặt mật khẩu mới: nhập 2 lần. Lỗi trả 422 kèm `issues` ghi rõ điều kiện chưa đạt. */
export function newPasswordSchema(user: { username: string; email: string }) {
  return z
    // Chuẩn hóa NFC ngay trong schema: đếm độ dài, so khớp và băm đều trên cùng một dạng.
    .object({ newPassword: passwordString(1024), confirmPassword: passwordString(1024) })
    .superRefine((value, ctx) => {
      for (const message of passwordProblems(value.newPassword, user.username, ...emailNames(user.email))) {
        ctx.addIssue({ code: 'custom', path: ['newPassword'], message })
      }
      if (value.newPassword !== value.confirmPassword) {
        ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Mật khẩu nhập lại chưa khớp với ô trên.' })
      }
    })
}

/** Lỗi 422 cho một trường, cùng định dạng với lỗi Zod (`src/lib/errors.ts` đổi ZodError → 422). */
export function fieldError(path: string, message: string): z.ZodError {
  return new z.ZodError([{ code: 'custom', path: [path], message, input: undefined }])
}
