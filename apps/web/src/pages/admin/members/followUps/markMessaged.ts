import { api, ApiError } from '../../../../lib/api'

/** Ghi là đã nhắn bạn này. Trả thời điểm cập nhật mới, hoặc null khi chưa ghi được. */
export async function markMessaged(memberId: string, updatedAt: string | null, toast: (text: string) => void): Promise<string | null> {
  try {
    return (await api<{ updatedAt: string }>(`/admin/follow-ups/${memberId}`, { method: 'PATCH', body: { updatedAt, messaged: true } })).updatedAt
  } catch (caught) {
    toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa ghi được là đã nhắn. Bạn thử lại giúp nhé.')
    return null
  }
}
