import { ApiError } from './api'

export const CHECK_FIELDS = 'Bạn kiểm tra lại các ô được đánh dấu giúp tụi mình nhé.'

function collect(error: unknown, key: (path: unknown[]) => string): Record<string, string[]> {
  if (!(error instanceof ApiError)) return {}
  // 409 do trùng dữ liệu của một ô: API trả kèm tên ô (vd MSSV đã có người dùng).
  if (error.status === 409 && typeof error.data?.field === 'string') return { [error.data.field]: [error.message] }
  if (error.status !== 422) return {}
  const result: Record<string, string[]> = {}
  for (const issue of error.issues) {
    if (!issue || typeof issue !== 'object') continue
    const { path, message } = issue as { path?: unknown[]; message?: unknown }
    const field = key(path ?? [])
    if (typeof message !== 'string' || result[field]?.includes(message)) continue
    result[field] = [...(result[field] ?? []), message]
  }
  return result
}

/** Gom lỗi 422 của API theo tên trường: `{ newPassword: ['Mật khẩu phải có ít nhất 15 ký tự.'] }`. */
export const fieldErrors = (error: unknown) => collect(error, (path) => String(path[0] ?? ''))

/** Như `fieldErrors` nhưng theo đường dẫn đầy đủ, cho trường lồng nhau: `{ 'questions.1.label': [...] }`. */
export const pathErrors = (error: unknown) => collect(error, (path) => path.join('.'))

/**
 * Bỏ lỗi của các ô vừa sửa. `names` là đường dẫn (`questions.1.label`) hoặc cả nhóm (`questions`); câu hỏi khác còn lỗi thì
 * lỗi của nhóm vẫn còn.
 */
export function withoutFields(errors: { fields: Record<string, string[]>; paths: Record<string, string[]> }, names: string[]) {
  const paths = Object.fromEntries(Object.entries(errors.paths).filter(([key]) => !names.some((name) => key === name || key.startsWith(`${name}.`))))
  const left = new Set(Object.keys(paths).map((key) => key.split('.')[0]))
  return { paths, fields: Object.fromEntries(Object.entries(errors.fields).filter(([name]) => left.has(name))) }
}
