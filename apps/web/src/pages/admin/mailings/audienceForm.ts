import type { Audience, AudienceOptions } from './types'

/** Lựa chọn đang có trên màn: giữ riêng từng loại để đổi qua lại không mất. */
export type AudienceForm = {
  kind: Audience['kind']
  who: 'ALL' | 'MANAGERS' | 'BOARD'
  departmentIds: string[]
  roundId: string
  group: 'ALL' | 'OPEN' | 'ACCEPTED' | 'WAITLISTED' | 'REJECTED'
  eventId: string
}

const BLANK: AudienceForm = { kind: 'MEMBERS', who: 'ALL', departmentIds: [], roundId: '', group: 'ALL', eventId: '' }
export const toForm = (audience: Audience | null): AudienceForm => ({ ...BLANK, ...audience })

/** Nhóm gửi cho máy chủ; null khi chưa chọn đủ. Chưa chọn đợt, buổi thì lấy cái mới nhất. */
export function toAudience(form: AudienceForm, options: AudienceOptions | undefined): Audience | null {
  if (form.kind === 'MEMBERS') return { kind: form.kind, who: form.who }
  if (form.kind === 'DEPARTMENTS') return form.departmentIds.length > 0 ? { kind: form.kind, departmentIds: form.departmentIds } : null
  if (form.kind === 'APPLICANTS') {
    const roundId = form.roundId || options?.rounds[0]?.id
    return roundId ? { kind: form.kind, roundId, group: form.group } : null
  }
  const eventId = form.eventId || options?.events[0]?.id
  return eventId ? { kind: form.kind, eventId } : null
}

export const WHO = { ALL: 'Cả CLB', MANAGERS: 'Các trưởng ban', BOARD: 'Ban Chủ nhiệm' } as const
export const GROUP = { ALL: 'Mọi đơn', OPEN: 'Chưa có kết quả', ACCEPTED: 'Được nhận', WAITLISTED: 'Dự bị', REJECTED: 'Không nhận' } as const

/** Tên nhóm để hỏi lại trước khi gửi. */
export function audienceName(audience: Audience, options: AudienceOptions | undefined) {
  if (audience.kind === 'MEMBERS') return WHO[audience.who]
  if (audience.kind === 'DEPARTMENTS') {
    const names = options?.departments.filter(({ id }) => audience.departmentIds.includes(id)).map(({ name }) => name.replace(/^ban /i, ''))
    return `Ban ${names?.join(', ')}`
  }
  if (audience.kind === 'APPLICANTS') return `${options?.rounds.find(({ id }) => id === audience.roundId)?.title ?? 'Đợt tuyển'}, ${GROUP[audience.group].toLowerCase()}`
  return `Người giữ chỗ ${options?.events.find(({ id }) => id === audience.eventId)?.title ?? 'sự kiện đã chọn'}`
}
