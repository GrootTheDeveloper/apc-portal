import type { RoundScore } from '../../../../lib/contest'

/** Một thí sinh, GET /admin/events/:id/contestants. */
export type Contestant = {
  id: string
  isMember: boolean
  fullName: string
  avatarUrl: string | null
  email: string | null
  phone: string | null
  studentId: string | null
  cohort: string | null
  faculty: string | null
  school: string | null
  registeredAt: string
  judgeAccount: string | null
  notForPrize: boolean
  allowsPhoto: boolean
}
export type Contestants = { items: Contestant[] }

export type Round = 'QUALIFIER' | 'FINAL'
export const ROUND_LABELS: Record<Round, string> = { QUALIFIER: 'Sơ loại', FINAL: 'Chung kết' }

export type Standing = RoundScore & {
  id: string
  fullName: string
  studentId: string | null
  cohort: string | null
  school: string | null
  notForPrize: boolean
  prizeId: string | null
  qualifier: RoundScore | null
  final: RoundScore | null
  rank: number | null
}

/** `id` trống là giải gợi ý, chưa lưu. */
export type Prize = { id: string | null; name: string; quantity: number }

/** GET /admin/events/:id/results, và là phản hồi của mọi thao tác ghi điểm, giải. */
export type Results = {
  hasQualifier: boolean
  scoredRounds: Round[]
  contestantCount: number
  publishedAt: string | null
  papers: { prizes: number; participation: number; issued: number }
  prizes: Prize[]
  standings: Standing[]
}

/** Một dòng của tệp điểm sau khi đọc thử. */
export type ScoreLine = { line: number; account: string; points: number | null; seconds: number; problem: string | null; registrationId: string | null; /** tên do người nhập chọn trên dòng */ picked?: boolean }

/** "Khóa 5" với sinh viên UMT, tên trường với khách. */
export const cohortOrSchool = ({ cohort, school }: { cohort: string | null; school: string | null }) => school ?? cohort ?? '–'

export const winnersOf = (results: Results, prize: Prize) => results.standings.filter((row) => prize.id !== null && row.prizeId === prize.id)

/** Hai giải liền nhau mà giải sau lại hơn hạng giải trước, thường do chọn giải rồi mới nhập điểm chung kết. */
export function swappedPrizes(results: Results): [Prize, Prize] | undefined {
  const given = results.prizes.map((prize) => ({ prize, ranks: winnersOf(results, prize).map(({ rank }) => rank ?? Infinity) })).filter(({ ranks }) => ranks.length > 0)
  const at = given.findIndex(({ ranks }, index) => index > 0 && Math.min(...ranks) < Math.max(...given[index - 1]!.ranks))
  return at > 0 ? [given[at - 1]!.prize, given[at]!.prize] : undefined
}
