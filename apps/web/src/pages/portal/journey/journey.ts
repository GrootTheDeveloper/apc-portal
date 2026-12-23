import { schoolYearOf } from '../../../lib/clubYear'
import { vnParts } from '../../../lib/format'
import { weeklyStreak } from './streak'

/** GET /portal/me/journey, mới nhất trước */
export type JourneyItem = {
  eventId: string
  title: string
  startAt: string
  location: string | null
  isOnline: boolean
  /** năm học của buổi, ghi bằng năm bắt đầu */
  year: number
  /** HELD: đã giữ chỗ, chưa diễn ra xong · WAITING: đã qua, chưa ghi kết quả */
  state: 'HELD' | 'WAITING' | 'PRESENT' | 'EXCUSED' | 'ABSENT'
  finalized: boolean
  appealed: boolean
  certificateId: string | null
}
/** giấy khen của một học kỳ */
export type JourneyPraise = { certificateId: string; year: number; term: number; issuedAt: string }
export type JourneyData = { joinedAt: string | null; items: JourneyItem[]; praises: JourneyPraise[] }
/** Một tờ trong tab Giấy: của một buổi hoặc giấy khen. */
export type JourneyPaper = { id: string; title: string; date: string; year: number }

export const STATE_CHIP: Record<JourneyItem['state'], { label: string; tone: string }> = {
  HELD: { label: 'Đã giữ chỗ', tone: 'bg-apc-gold-pale text-[#6B4700]' },
  WAITING: { label: 'Chờ chốt', tone: 'bg-soft text-muted' },
  PRESENT: { label: 'Có mặt', tone: 'bg-apc-blue-pale text-[#0B4A94]' },
  EXCUSED: { label: 'Có phép', tone: 'bg-soft text-muted' },
  ABSENT: { label: 'Vắng', tone: 'bg-soft text-muted' },
}

export const placeOf = ({ location, isOnline }: Pick<JourneyItem, 'location' | 'isOnline'>) => location || (isOnline ? 'Online' : 'Chưa có địa điểm')

/** Các năm có trong hành trình, mới nhất trước; năm học hiện tại và năm đang xem luôn có mặt. */
export const journeyYears = (items: readonly JourneyItem[], selected: number, now = new Date()) =>
  [...new Set([schoolYearOf(now), selected, ...items.map((item) => item.year)])].sort((a, b) => b - a)

const GOALS = [1, 5, 10, 20]
/** Mốc số buổi kế tiếp; qua 20 thì cứ mỗi 10 buổi một mốc. */
export const nextGoal = (present: number) => GOALS.find((goal) => goal > present) ?? Math.floor(present / 10) * 10 + 10

/** Số liệu của một năm học. Tỷ lệ chỉ chia trên buổi đã chốt; vắng có phép không tính. */
export function yearStats(items: readonly JourneyItem[]) {
  const present = items.filter((item) => item.state === 'PRESENT')
  const counted = items.filter((item) => item.finalized && (item.state === 'PRESENT' || item.state === 'ABSENT'))
  const attended = counted.filter((item) => item.state === 'PRESENT').length
  // Có phép và chưa chốt thì không làm đứt chuỗi tuần.
  const streak = weeklyStreak(items.filter((item) => item.state === 'PRESENT' || item.state === 'ABSENT').map((item) => ({ endAt: item.startAt, present: item.state === 'PRESENT' })))
  return { present: present.length, rate: counted.length > 0 ? Math.round((attended / counted.length) * 100) : null, streak }
}

export type Milestone = { label: string; note: string; state: 'done' | 'next' | 'later'; need: number }

/** Năm cột mốc trong một năm học; `past` là năm đã qua, không còn mốc nào đang tới. */
export function milestones(items: readonly JourneyItem[], past = false): Milestone[] {
  const { present, streak } = yearStats(items)
  const dates = items.filter((item) => item.state === 'PRESENT').map((item) => item.startAt).sort((a, b) => a.localeCompare(b))
  const next = GOALS.find((goal) => goal > present)
  const count = (need: number): Milestone => {
    const label = need === 1 ? 'Buổi đầu tiên' : `${need} buổi có mặt`
    if (present >= need) return { label, need, state: 'done', note: `Đã đạt vào tháng ${vnParts(dates[need - 1]!).month}` }
    if (past) return { label, need, state: 'later', note: `Năm đó bạn có mặt ${present} buổi` }
    if (need !== next) return { label, need, state: 'later', note: 'Cột mốc sau đó' }
    return { label, need, state: 'next', note: present === 0 ? 'Bạn ghé một buổi là đạt mốc này' : `Bạn đã tham gia ${present} buổi, còn ${need - present} buổi nữa là đạt mốc này` }
  }
  const weeks: Milestone =
    streak.longest >= 3
      ? { label: '3 tuần liền', need: 3, state: 'done', note: streak.current >= 3 && !past ? `Bạn đã đạt mốc này và đang duy trì ${streak.current} tuần liền` : `Chuỗi dài nhất của bạn là ${streak.longest} tuần` }
      : past
        ? { label: '3 tuần liền', need: 3, state: 'later', note: `Chuỗi dài nhất của bạn là ${streak.longest} tuần` }
        : { label: '3 tuần liền', need: 3, state: present > 0 ? 'next' : 'later', note: streak.current > 0 ? `Bạn đang có ${streak.current} tuần liền, còn ${3 - streak.current} tuần nữa là đạt mốc này` : 'Bạn tới đều ba tuần liên tiếp là đạt mốc này' }
  return [count(1), count(5), weeks, count(10), count(20)]
}

/** Số buổi từng tháng của năm học, 9 tới 6; tháng 7, 8 chỉ hiện khi có buổi. */
export function monthBars(items: readonly JourneyItem[]) {
  const inMonth = (month: number) => items.filter((item) => vnParts(item.startAt).month === month)
  return [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8]
    .map((month) => ({
      month,
      done: inMonth(month).filter((item) => item.state === 'PRESENT').length,
      held: inMonth(month).filter((item) => item.state === 'HELD').length,
    }))
    .filter(({ month, done, held }) => (month !== 7 && month !== 8) || done + held > 0)
}

/** Giấy xếp theo năm học, giấy khen đứng đầu năm, rồi mới nhất trước. `waiting` là buổi sắp tới gần nhất đã giữ chỗ, đặt ở năm của nó. */
export function certificateGroups(items: readonly JourneyItem[], praises: readonly JourneyPraise[] = []) {
  const papers: JourneyPaper[] = [
    ...praises.map(({ certificateId, year, term, issuedAt }) => ({ id: certificateId, title: `Giấy khen học kỳ ${term}`, date: issuedAt, year })),
    ...items.flatMap(({ certificateId, title, startAt, year }) => (certificateId ? [{ id: certificateId, title, date: startAt, year }] : [])),
  ]
  const waiting = items.filter((item) => item.state === 'HELD').at(-1) ?? null
  const years = [...new Set([...papers.map((item) => item.year), ...(waiting ? [waiting.year] : [])])].sort((a, b) => b - a)
  return {
    total: papers.length,
    groups: years.map((year) => ({ year, papers: papers.filter((item) => item.year === year), waiting: waiting?.year === year ? waiting : null })),
  }
}
