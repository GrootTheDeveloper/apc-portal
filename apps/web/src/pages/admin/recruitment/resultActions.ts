import { api } from '../../../lib/api'
import { fillTemplate } from '../../../lib/email'
import type { ApplicationListItem } from '../../recruitment/types'
import type { MessageItem } from '../message-templates/types'
import { givenName } from './board'

export const applicationPath = (roundId: string, id: string) => `/admin/recruitment/${roundId}/applications/${id}`

/** Đánh dấu đã báo: khóa kết quả và gửi email. Gọi lại không gửi thư lần hai. */
export const markNotified = (roundId: string, app: ApplicationListItem) => api(`${applicationPath(roundId, app.id)}/result-notified`, { body: { updatedAt: app.updatedAt } })

/** Tài khoản vừa tạo. Mật khẩu tạm chỉ nằm ở đây, rời trang là mất. */
export type NewAccount = { email: string; password: string; text: string }

type Converted = { alreadyConverted: boolean; user: { email: string; fullName: string }; temporaryPassword?: string }

/** Tạo tài khoản; trả null khi người khác vừa tạo rồi, lúc đó không còn mật khẩu để hiện. */
export async function createMemberAccount(roundId: string, applicationId: string): Promise<NewAccount | null> {
  // Lấy lời nhắn trước, để không có lúc nào tài khoản đã tạo mà tin chưa soạn được.
  const { items } = await api<{ items: MessageItem[] }>('/admin/message-templates')
  const { user, temporaryPassword } = await api<Converted>(`${applicationPath(roundId, applicationId)}/convert`, { method: 'POST' })
  if (!temporaryPassword) return null
  const { text } = fillTemplate(items.find(({ key }) => key === 'TEMPORARY_PASSWORD')!.body, {
    'Tên': givenName(user.fullName),
    'Trang đăng nhập': `${window.location.origin}/login`,
    'Email đăng nhập': user.email,
    'Mật khẩu': temporaryPassword,
  })
  return { email: user.email, password: temporaryPassword, text }
}
