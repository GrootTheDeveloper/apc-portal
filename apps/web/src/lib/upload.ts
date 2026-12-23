import { api } from './api'

export type FilePurpose = 'CONTENT_IMAGE' | 'AVATAR' | 'DOCUMENT' | 'COVER' | 'FEED_IMAGE' | 'EVENT_RULES' | 'RECEIPT' | 'ACHIEVEMENT_PROOF'

const MAX_SIZE = 20 * 1024 * 1024
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
export const DOCUMENT_ACCEPT = [
  IMAGE_ACCEPT,
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
].join(',')

/** Trình duyệt không lọc loại tệp khi kéo thả, dán. Tài liệu thì để API kiểm, vì máy không có Office gửi loại tệp trống. */
export function rejectReason(file: File, purpose: FilePurpose) {
  if (/\.hei[cf]$/i.test(file.name)) return 'Tụi mình chưa đọc được loại ảnh này, bạn đổi sang JPG giúp nhé.'
  if (purpose === 'EVENT_RULES') {
    if (file.type !== 'application/pdf') return 'Thể lệ cần là tệp PDF, bạn chọn tệp khác nhé. Bạn đổi sang PDF giúp nhé.'
  } else if (purpose !== 'DOCUMENT' && !IMAGE_ACCEPT.split(',').includes(file.type)) return 'Tệp này không phải ảnh JPG, PNG, WebP hay GIF. Bạn chọn ảnh khác giúp nhé.'
  if (file.size > MAX_SIZE) return 'Tệp này lớn hơn 20 MB. Bạn thu nhỏ lại rồi thử lần nữa nhé.'
  return ''
}

/** Tải một tệp lên, trả về mã tệp. */
export async function uploadFile(file: File, purpose: FilePurpose) {
  const form = new FormData()
  form.append('purpose', purpose) // purpose phải đứng trước file (server đọc tuần tự)
  form.append('file', file)
  return (await api<{ id: string }>('/portal/files', { body: form })).id
}
