import { formatDate } from '../../../lib/format'
import { shortName } from '../feed/text'

export type MyMilestone = { id: string; title: string; date: string; doneAt: string | null }
export type MyTeammate = { userId: string; fullName: string; part: string | null; isMentor: boolean }

/** "Máy chấm bài" → "máy chấm bài", nhưng "API nộp bài", "UMTOJ" giữ nguyên. */
const lower = (text: string) => (/^\p{Lu}(?![\p{Lu}\d])/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text)

export function roleText(me: { fullName: string; part: string | null; isMentor: boolean }): string {
  const role = me.part ? `phụ trách ${lower(me.part)}` : me.isMentor ? 'hướng dẫn cả nhóm' : ''
  return `Bạn là ${me.fullName}${role && `, ${role}`}.`
}

/** "Đang làm: chấm thêm Python. Kế tiếp: sơ loại APC Contest 27/03/2027." */
export function milestonesText(milestones: readonly MyMilestone[]): string {
  if (milestones.length === 0) return 'Nhóm chưa đặt mốc nào.'
  const [current, next] = milestones.filter((milestone) => !milestone.doneAt)
  if (!current) return 'Nhóm đã xong mọi mốc.'
  return `Đang làm: ${lower(current.title)}.${next ? ` Kế tiếp: ${lower(next.title)} ${formatDate(next.date)}.` : ''}`
}

/** "Gia Long: máy chấm bài. Hữu Tín: hướng dẫn." */
export const teamText = (members: readonly MyTeammate[]) =>
  members.length === 0
    ? 'Chưa có bạn nào trong nhóm.'
    : members.map(({ fullName, part, isMentor }) => `${shortName(fullName)}: ${isMentor ? 'hướng dẫn' : part ? lower(part) : 'chưa ghi phần việc'}.`).join(' ')
