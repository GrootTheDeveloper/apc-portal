export type GuestKind = 'UMT' | 'OTHER_SCHOOL' | 'WORKING'

/** Câu đồng ý hiện khi khách giữ chỗ. Trùng từng chữ với bản API lưu lại: apps/api/src/modules/events/guestConsent.ts. */
export function guestConsent(kind: GuestKind, hasQuestions: boolean) {
  const keep = ['tên', 'email', 'Zalo']
  if (kind !== 'WORKING') keep.push('trường')
  if (kind === 'UMT') keep.push('MSSV', 'lớp')
  if (hasQuestions) keep.push('câu trả lời')
  return {
    keep: keep.join(', '),
    purpose: 'giữ chỗ, điểm danh và nộp danh sách người tham dự cho trường',
    remove: 'sau 12 tháng, hoặc khi bạn yêu cầu xóa',
  }
}

export const CONTACT_CONSENT = 'Cho APC giữ số để mời mình vào buổi sau'
