import { z } from 'zod'

import { db } from '../../db/client.js'
import type { OfficerPosition, Prisma } from '../../db/generated/client.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { consentedSubjects } from '../consent/service.js'
import { avatarPath, ensureShareCode, POSITION_LABEL } from '../faces/people.js'
import { loadStats, statsYearSelect } from './stats.js'

const highlight = z.object({ title: z.string(), text: z.string().nullish() })
const ORDER = Object.keys(POSITION_LABEL)

const personSelect = { id: true, fullName: true, avatarUrl: true, memberStatus: true, status: true } satisfies Prisma.UserSelect
type Officer = { position: OfficerPosition | null; user: Prisma.UserGetPayload<{ select: typeof personSelect }> | null }

/**
 * GET /public/years: các năm đang chạy và đã khép, mới nhất trước. Tên và ảnh Ban Chủ nhiệm chỉ có khi bạn đó đang đồng ý
 * công khai; người không còn tài khoản thì không có đồng ý nào để dựa vào nên không trả.
 */
export async function listPublicYears(now = new Date()) {
  const [years, running, projects] = await Promise.all([
    db.clubYear.findMany({
      where: { status: { in: ['RUNNING', 'CLOSED'] } },
      select: { ...statsYearSelect, tag: true, headline: true, highlights: true, officers: { where: { position: { not: 'DEPARTMENT_HEAD' } }, select: { position: true, user: { select: personSelect } } } },
      orderBy: { startYear: 'desc' },
    }),
    // Năm đang chạy lấy từ vai đang có hiệu lực.
    db.userRole.findMany({ where: { role: 'BOARD', ...activeRoleWhere(now) }, select: { position: true, user: { select: personSelect } } }),
    db.yearProgram.findMany({ where: { projectId: { not: null }, status: { not: 'CANCELLED' }, project: { status: 'PUBLISHED' } }, distinct: ['year', 'projectId'], select: { year: true } }),
  ])
  const officersOf = (year: (typeof years)[number]): Officer[] => (year.status === 'RUNNING' ? running : year.officers)
  const ids = [...new Set(years.flatMap((year) => officersOf(year).flatMap(({ user }) => (user && user.memberStatus !== 'LEFT' && user.status !== 'INACTIVE' ? [user.id] : []))))]
  const [stats, names, photos] = await Promise.all([loadStats(db, years), consentedSubjects('PUBLIC_NAME', ids), consentedSubjects('PUBLIC_PHOTO', ids)])
  const codes = new Map(await Promise.all(ids.filter((id) => names.has(id) && photos.has(id)).map(async (id) => [id, await ensureShareCode(id)] as const)))

  return {
    items: years.map((year) => {
      const { members, programs, fanpagePosts } = stats.get(year.startYear)!
      return {
        year: year.startYear,
        running: year.status === 'RUNNING',
        tag: year.tag,
        headline: year.headline,
        highlights: z.array(highlight).catch([]).parse(year.highlights),
        board: officersOf(year)
          .flatMap(({ position, user }) => {
            const code = user && codes.get(user.id)
            return user && names.has(user.id) ? [{ position, title: (position && POSITION_LABEL[position]) ?? 'Ban Chủ nhiệm', fullName: user.fullName, avatarUrl: user.avatarUrl && code ? avatarPath(code) : null }] : []
          })
          .sort((a, b) => (ORDER.indexOf(a.position ?? '') + 1 || 9) - (ORDER.indexOf(b.position ?? '') + 1 || 9) || a.fullName.localeCompare(b.fullName, 'vi'))
          .map(({ position: _position, ...person }) => person),
        counts: { members, projects: projects.filter((project) => project.year === year.startYear).length || null, programs, posts: fanpagePosts },
      }
    }),
  }
}
