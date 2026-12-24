import { db } from '../../db/client.js'
import { vnDay } from '../../lib/vnTime.js'

/** Tên giải lưu gọn ("Nhất"), chỗ khác hiện "Giải Nhất". */
const prizeTitle = (name: string) => (/^giải /i.test(name) ? name : `Giải ${name}`)

export const yearOf = (value: Date | string) => Number(vnDay(value).slice(0, 4))
export const monthOf = (value: Date | string) => Number(vnDay(value).slice(5, 7))

/**
 * Giải, dự án và buổi đã tổ chức của một bạn, nguồn chung cho trang công khai và trang Thành tích của tôi. Chỉ lấy dự án, buổi và
 * cuộc thi mà khách cũng xem được. Giải tự thêm có đủ mọi trạng thái trừ đã xóa: nơi trả ra ngoài phải tự lọc APPROVED.
 */
export async function loadWorks(userId: string) {
  const [own, prizes, projects, organizing] = await Promise.all([
    db.achievement.findMany({
      where: { userId, status: { not: 'ARCHIVED' } },
      select: { id: true, title: true, organizer: true, year: true, month: true, status: true, proofUrl: true, proofs: { select: { id: true, storedFileId: true }, orderBy: { order: 'asc' } }, reviewNote: true, reviewedAt: true, createdAt: true },
    }),
    db.eventRegistration.findMany({
      where: {
        userId,
        status: 'REGISTERED',
        prize: { is: { archivedAt: null } },
        event: { audience: 'PUBLIC', status: { in: ['PUBLISHED', 'ENDED', 'ARCHIVED'] }, resultsPublishedAt: { not: null } },
      },
      select: { id: true, prize: { select: { name: true } }, event: { select: { title: true, endAt: true, resultsPublishedAt: true } } },
    }),
    db.projectMember.findMany({
      where: { userId, project: { status: 'PUBLISHED' } },
      select: {
        part: true,
        since: true,
        leftAt: true,
        project: { select: { id: true, slug: true, title: true, summary: true, stage: true, stageNote: true, thumbnailUrl: true, publishedAt: true, createdAt: true } },
      },
    }),
    db.eventOrganizer.findMany({
      where: { userId, event: { audience: 'PUBLIC', status: 'ENDED' } },
      orderBy: [{ event: { startAt: 'desc' } }, { eventId: 'asc' }],
      select: {
        label: true,
        event: { select: { id: true, slug: true, title: true, eventType: true, coverImageUrl: true, startAt: true, publicNote: true, attendanceFinalizedAt: true } },
      },
    }),
  ])

  const finalized = organizing.flatMap(({ event }) => (event.attendanceFinalizedAt && !event.publicNote ? [event.id] : []))
  const present = await db.eventRegistration.groupBy({ by: ['eventId'], where: { eventId: { in: finalized }, status: 'REGISTERED', attendanceStatus: 'PRESENT' }, _count: true })
  const presentNote = (eventId: string) => {
    const count = present.find((row) => row.eventId === eventId)?._count
    return count ? `${count} bạn có mặt` : null
  }

  return {
    awards: [
      ...own.map(({ reviewedAt, createdAt, ...row }) => ({ ...row, key: `achievement:${row.id}`, id: row.id as string | null, fromClub: false, at: reviewedAt ?? createdAt })),
      ...prizes.map(({ id, prize, event }) => ({
        key: `prize:${id}`,
        id: null,
        title: prizeTitle(prize!.name),
        organizer: event.title,
        year: yearOf(event.endAt),
        month: monthOf(event.endAt) as number | null,
        status: 'APPROVED' as const,
        proofUrl: null,
        proofs: [],
        reviewNote: null,
        fromClub: true,
        at: event.resultsPublishedAt!,
      })),
    ].sort((a, b) => b.year - a.year || (b.month ?? 0) - (a.month ?? 0) || b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key)),
    projects: projects
      .map(({ part, since, leftAt, project: { id, publishedAt, createdAt, ...project } }) => ({
        ...project,
        key: `project:${id}`,
        part,
        active: !leftAt && project.stage !== 'DONE',
        at: leftAt ?? since ?? publishedAt ?? createdAt,
      }))
      .sort((a, b) => Number(b.active) - Number(a.active) || b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key)),
    organized: organizing.map(({ label, event: { id, publicNote, attendanceFinalizedAt: _finalized, ...event } }) => ({
      ...event,
      key: `event:${id}`,
      label,
      note: publicNote || presentNote(id),
    })),
  }
}
export type Works = Awaited<ReturnType<typeof loadWorks>>
