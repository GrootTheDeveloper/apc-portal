import { z } from 'zod'

import { db } from '../../db/client.js'
import type { ContestRound, Prisma } from '../../db/generated/client.js'

// Xếp hạng cuộc thi và các truy vấn mà cả trang quản trị lẫn trang công khai cùng dùng.

type RoundScore = { points: number; seconds: number }
type Scored = { notForPrize: boolean; scores: readonly (RoundScore & { round: ContestRound })[] }

export type Standing = { points: number; seconds: number; qualifier: RoundScore | null; final: RoundScore | null; rank: number | null }

/**
 * Ai có điểm thì có tổng hai vòng; nhiều điểm hơn đứng trên, bằng điểm thì nhanh hơn đứng trên, bằng cả hai thì cùng hạng và
 * hạng kế tiếp nhảy số (1, 2, 2, 4). Khách không xét giải đứng đúng chỗ theo điểm nhưng không chiếm hạng nào.
 */
export function rankContestants<T extends Scored>(people: readonly T[]): (T & Standing)[] {
  const rows = people
    .filter(({ scores }) => scores.length > 0)
    .map((person) => {
      const of = (round: ContestRound) => {
        const score = person.scores.find((item) => item.round === round)
        return score ? { points: score.points, seconds: score.seconds } : null
      }
      const sum = (key: 'points' | 'seconds') => person.scores.reduce((total, score) => total + score[key], 0)
      return { ...person, points: sum('points'), seconds: sum('seconds'), qualifier: of('QUALIFIER'), final: of('FINAL'), rank: null as number | null }
    })
    .sort((a, b) => b.points - a.points || a.seconds - b.seconds)
  let previous: (typeof rows)[number] | undefined
  rows
    .filter((row) => !row.notForPrize)
    .forEach((row, index) => {
      row.rank = previous && previous.points === row.points && previous.seconds === row.seconds ? previous.rank : index + 1
      previous = row
    })
  return rows
}

/** Thi đủ các vòng của cuộc thi: có giấy xác nhận. */
export const finishedAllRounds = (row: Pick<Standing, 'qualifier' | 'final'>, hasQualifier: boolean) => row.final !== null && (!hasQualifier || row.qualifier !== null)

export const standingSelect = {
  id: true,
  userId: true,
  notForPrize: true,
  scores: { select: { round: true, points: true, seconds: true } },
} satisfies Prisma.EventRegistrationSelect

/** Bảng xếp hạng của những bạn còn trong danh sách. */
export async function contestStandings(eventId: string) {
  return rankContestants(await db.eventRegistration.findMany({ where: { eventId, status: 'REGISTERED' }, orderBy: { registeredAt: 'asc' }, select: standingSelect }))
}

/** Kết quả của một bạn, chỉ sau khi Ban Chủ nhiệm đã báo. */
export async function contestResultOf(event: { id: string; resultsPublishedAt: Date | null }, registrationId: string) {
  if (!event.resultsPublishedAt) return null
  const row = (await contestStandings(event.id)).find(({ id }) => id === registrationId)
  if (!row) return null
  const { prize } = await db.eventRegistration.findUniqueOrThrow({ where: { id: registrationId }, select: { prize: { select: { name: true } } } })
  return { points: row.points, seconds: row.seconds, qualifier: row.qualifier, final: row.final, rank: row.rank, prize: prize?.name ?? null }
}

/** Đường dẫn tải thể lệ: chỉ khi tệp đã công khai và quét xong. */
export const publicRulesSelect = { select: { id: true, visibility: true, scanStatus: true } } as const
export const publicRulesId = (file: { id: string; visibility: string; scanStatus: string } | null) => (file?.visibility === 'PUBLIC' && file.scanStatus === 'CLEAN' ? file.id : null)

/** Tài khoản máy chấm lưu chữ thường; ô trống là chưa có. */
export const judgeAccount = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^([a-z0-9][a-z0-9._-]{0,39})?$/, 'Tài khoản chỉ gồm chữ không dấu, chữ số và dấu . _ -')
  .nullish()
  .transform((value) => value || null)

/** Tài khoản còn nằm ở dòng đã hủy thì nhả ra, để cấp lại được cho bạn khác. */
export const releaseJudgeAccounts = (tx: Prisma.TransactionClient, eventId: string, accounts: string[]) =>
  tx.eventRegistration.updateMany({ where: { eventId, status: 'CANCELLED', judgeAccount: { in: accounts } }, data: { judgeAccount: null } })
