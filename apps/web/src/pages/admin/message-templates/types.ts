export type MessageItem = {
  key: string
  group: keyof typeof GROUP_LABEL
  label: string
  sentWhen: string
  channel: 'EMAIL' | 'ZALO'
  subject: string
  body: string
  /** mục tự điền dùng được, kèm giá trị xem trước */
  samples: Record<string, string>
  note: string | null
  button: string | null
  buttonKind: 'primary' | 'outline' | 'zalo'
  image: string | null
  isDefault: boolean
  updatedAt: string | null
}

/** Phần đang sửa chưa lưu, kèm bản gốc đã thấy lúc bắt đầu sửa để phát hiện người khác vừa đổi. */
export type Draft = { subject: string; body: string; updatedAt: string | null }

export const GROUP_LABEL = { RECRUITMENT: 'Tuyển thành viên', EVENT: 'Sự kiện', CONTEST: 'Cuộc thi' } as const
