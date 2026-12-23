export type YearHighlight = { title: string; text: string | null }
export type PublicYear = {
  year: number
  running: boolean
  tag: string | null
  headline: string | null
  highlights: YearHighlight[]
  /** "31 bạn", "Hơn 620 lượt" */
  facts: string[]
  /** `fullName` trống khi người đó không còn đồng ý hiện tên */
  board: { title: string; fullName: string | null; avatarUrl: string | null }[]
}

/** "31 bạn" tách thành số và chữ; không mở đầu bằng số thì cả câu là chữ. */
export function splitFact(fact: string): [string, string] {
  const match = /^((?:hơn |gần |khoảng )?\d[\d.,]*)\s+(.+)$/iu.exec(fact.trim())
  return match ? [match[1]!, match[2]!] : ['', fact.trim()]
}

/** Câu đầu của tiêu đề in đậm, phần còn lại là câu kể thêm. Dấu chấm trong "1.200" hay "2.0" không tính là hết câu. */
export function splitHeadline(headline: string): [string, string] {
  const match = /^(.+?[.!?])\s+(.+)$/su.exec(headline.trim())
  return match ? [match[1]!, match[2]!] : [headline.trim(), '']
}

/** Điểm nhấn chỉ có tên là một con số để kể nhanh, thay cho số đếm; có câu kể thì đứng thành thẻ riêng. */
export function yearFacts({ highlights, facts }: PublicYear) {
  const told = highlights.filter((item) => !item.text).map((item) => item.title)
  return told.length > 0 ? told : facts
}

// Xếp từ hẹp tới rộng: "Ôn Olympic Tin" là buổi học, không phải cuộc thi.
const TYPES: [RegExp, string][] = [
  [/(^|\s)(ôn|học|training)\s/iu, 'Training'],
  [/workshop/iu, 'Workshop'],
  [/seminar|talk/iu, 'Tech Talk'],
  [/contest|olympic|techgen|cuộc thi/iu, 'Cuộc thi'],
  [/demo|hackathon/iu, 'Hackathon'],
]
/** Loại sự kiện đoán theo tên, chỉ để chọn hình đứng cạnh. */
export const highlightType = (title: string) => TYPES.find(([pattern]) => pattern.test(`${title} `))?.[1] ?? 'Giao lưu'
