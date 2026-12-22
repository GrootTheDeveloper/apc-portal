import { z } from 'zod'

import { cleanCode } from '../../lib/ids.js'

/** Sai email hay sai mã đều cùng một câu, không cho biết phần nào sai (SEC-05). */
export const LOOKUP_NOT_FOUND =
  'Tụi mình chưa tìm thấy đơn hay vé nào khớp. Bạn kiểm tra lại từng ký tự của mã và email rồi thử lại nhé.'

/** Email và mã của chính chủ, dùng cho xem lại đơn, vé và mọi thao tác không cần đăng nhập trên đơn, vé đó. */
export const lookupInput = z.object({
  code: z
    .string()
    .max(64, 'Mã này dài quá, bạn kiểm tra lại giúp tụi mình nhé.')
    .transform(cleanCode)
    .pipe(z.string().min(1, 'Bạn nhập mã giúp tụi mình nhé.').max(32, 'Mã này dài quá, bạn kiểm tra lại giúp tụi mình nhé.')),
  email: z.string().trim().pipe(z.email().max(254)).transform((value) => value.toLowerCase()),
})
