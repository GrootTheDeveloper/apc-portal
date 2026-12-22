import { yearLabel } from '../../../../lib/clubYear'

type Brief = { id: string; title: string; startAt: string }
export type RolloverMember = { id: string; fullName: string; avatarUrl: string | null; cohort: string | null; department: string | null; choice: 'STAY' | 'LEAVE' | null }
export type Rollover = {
  year: number
  daysLeft: number
  opensAt: string
  /** đã tới tháng 10, mở được năm mới */
  canOpen: boolean
  stats: { programs: number | string; events: number; projects: number; visits: number | string; posts: number | string }
  missing: (Brief & { kind: 'ATTENDANCE' | 'REPORT' })[]
  hasReport: boolean
  nextPlan: { programs: number; hasDocument: boolean }
  lessons: { total: number; missing: Brief[] }
  members: RolloverMember[]
  handover: { status: 'DRAFT' | 'SCHEDULED' | 'DONE'; roles: number; papers: number }
  targets: { programs: number | null; visits: number | null; posts: number | null }
}

export type StepState = 'DONE' | 'DOING' | 'TODO'
export type Step = { number: 1 | 2 | 3 | 4 | 5; title: string; note: string; state: StepState }

const PAPERS = 3

/** Năm bước, trạng thái tính từ dữ liệu nên bỏ dở lúc nào quay lại cũng thấy đúng chỗ. */
export function rolloverSteps(data: Rollover): Step[] {
  const { stats, missing, lessons, members, handover } = data
  const lacking = missing.length + (data.hasReport ? 0 : 1)
  const written = lessons.total - lessons.missing.length
  const chosen = members.filter((member) => member.choice).length
  const scheduled = handover.status !== 'DRAFT'
  const papers = handover.papers === PAPERS ? 'giấy bầu đã đủ 3 tệp' : `giấy bầu còn thiếu ${PAPERS - handover.papers} tệp`
  const state = (done: boolean, started: boolean): StepState => (done ? 'DONE' : started ? 'DOING' : 'TODO')
  const steps: Step[] = [
    {
      number: 1,
      title: 'Chốt số liệu của năm',
      note:
        lacking === 0
          ? 'Đã đủ báo cáo và danh sách'
          : `Năm nay có ${stats.programs} chương trình (${stats.events} buổi, ${stats.projects} dự án), ${stats.visits} lượt tham gia và ${stats.posts} bài viết. Hiện còn thiếu ${lacking} mục.`,
      state: state(lacking === 0, true),
    },
    {
      number: 2,
      title: 'Viết lời dặn cho người sau',
      note: lessons.total === 0 ? 'Năm nay chưa có buổi lớn nào cần lời dặn' : `${written} trên ${lessons.total} buổi lớn đã có lời dặn`,
      state: state(written === lessons.total, written > 0),
    },
    { number: 3, title: 'Ai ở lại, ai ra trường', note: `Đã chọn ${chosen} trên ${members.length} bạn`, state: state(chosen === members.length, chosen > 0) },
    {
      number: 4,
      title: 'Giao vai cho Ban Chủ nhiệm mới',
      note: scheduled ? `Đã giao ${handover.roles} vai và ${papers}` : handover.roles > 0 ? `Đã chọn ${handover.roles} vai nhưng chưa lên lịch, ${papers}.` : `Hiện chưa giao vai và ${papers}.`,
      state: state(scheduled, handover.roles > 0),
    },
    { number: 5, title: `Mở năm học ${yearLabel(data.year + 1)}`, note: 'Chỉ tiêu sẽ được chép sang năm mới và năm cũ sẽ khóa lại.', state: 'TODO' },
  ]
  if (steps.slice(0, 4).every((step) => step.state === 'DONE')) steps[4]!.state = 'DOING'
  return steps
}

/** Câu dưới tên trang. */
export function progressText(data: Rollover, steps: readonly Step[]): string {
  const done = steps.filter((step) => step.state === 'DONE').length
  if (done === 4) return 'Bạn đã xong 4 trên 5 bước, còn một bước cuối nữa.'
  const time = data.daysLeft > 0 ? `Còn ${data.daysLeft} ngày nữa là hết nhiệm kỳ.` : 'Nhiệm kỳ này đã hết rồi.'
  return `${time} Bạn đã xong ${done} trên 5 bước, cứ làm dần từng bước cũng được.`
}
