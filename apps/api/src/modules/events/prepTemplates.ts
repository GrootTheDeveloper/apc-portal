import type { TaskAuto, TaskPhase } from '../../db/generated/client.js'
import { endOfVnDay } from '../../lib/vnTime.js'

const DAY_MS = 86_400_000
const QUARTER_MS = 15 * 60_000

type Times = { startAt: Date; endAt: Date; hasPartner: boolean }
type TemplateTask = { key: string; title: string; phase: TaskPhase; auto?: TaskAuto; dueAt: (event: Times) => Date }

/** Trường cần giấy trước buổi 30 ngày, có đơn vị ngoài trường thì 45 ngày. */
const paperLeadDays = (hasPartner: boolean) => (hasPartner ? 45 : 30)

/** Hết ngày thứ `days` tính từ ngày diễn ra; số âm là trước buổi. */
const day = (days: number) => (event: Times) => endOfVnDay(new Date(event.startAt.getTime() + days * DAY_MS))

const WORKSHOP: TemplateTask[] = [
  { key: 'invite', title: 'Đăng bài mời kèm poster', phase: 'BEFORE', dueAt: day(-7) },
  { key: 'guide', title: 'Gửi hướng dẫn chuẩn bị cho các bạn đã giữ chỗ', phase: 'BEFORE', dueAt: day(-2) },
  { key: 'equipment', title: 'Mượn ổ điện dài và thử máy chiếu', phase: 'BEFORE', dueAt: day(-1) },
  { key: 'show-code', title: 'Chiếu mã điểm danh', phase: 'DURING', auto: 'SHOW_CODE', dueAt: ({ startAt }) => new Date(startAt.getTime() - QUARTER_MS) },
  { key: 'photo', title: 'Chụp ảnh cả lớp', phase: 'DURING', dueAt: ({ endAt }) => new Date(endAt.getTime() - QUARTER_MS) },
  { key: 'finalize', title: 'Chốt điểm danh', phase: 'AFTER', auto: 'FINALIZE', dueAt: ({ endAt }) => endOfVnDay(endAt) },
  { key: 'recap', title: 'Viết tin tổng kết', phase: 'AFTER', auto: 'RECAP_POST', dueAt: day(3) },
  { key: 'report', title: 'Nộp báo cáo sau buổi cho Khoa', phase: 'AFTER', auto: 'SUBMIT_REPORT', dueAt: day(6) },
]

const CONTEST: TemplateTask[] = [
  { key: 'proposal', title: 'Nộp tờ trình và mượn phòng máy', phase: 'BEFORE', dueAt: (event) => day(-paperLeadDays(event.hasPartner))(event) },
  { key: 'problems', title: 'Ra đề', phase: 'BEFORE', dueAt: day(-21) },
  { key: 'tests', title: 'Tạo bộ test', phase: 'BEFORE', dueAt: day(-14) },
  { key: 'judge', title: 'Đưa đề lên máy chấm', phase: 'BEFORE', dueAt: day(-7) },
  { key: 'editorial', title: 'Viết lời giải', phase: 'BEFORE', dueAt: day(-7) },
  { key: 'proctors', title: 'Phân công ba người coi ba dãy', phase: 'BEFORE', dueAt: day(-3) },
  { key: 'poster', title: 'In poster và mượn standee', phase: 'BEFORE', dueAt: day(-14) },
  { key: 'prizes', title: 'Công bố giải', phase: 'AFTER', dueAt: day(2) },
  { key: 'review', title: 'Họp rút kinh nghiệm', phase: 'AFTER', dueAt: day(7) },
]

export const TASK_TEMPLATES = {
  WORKSHOP: { label: 'Workshop', tasks: WORKSHOP },
  CONTEST: { label: 'Cuộc thi', tasks: CONTEST },
} as const
export type TemplateKey = keyof typeof TASK_TEMPLATES
