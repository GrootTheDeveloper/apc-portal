import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { consentedSubjects } from '../consent/service.js'
import { avatarPath, compareRank, ensureShareCode, faceRank, POSITION_LABEL } from '../faces/people.js'
import { loadStats, statsYearSelect, type YearStats } from './stats.js'

// Trang "APC qua các năm" cho khách. Tên và ảnh chỉ hiện khi người đó còn đồng ý; không thì chỉ còn chức danh.

const personSelect = { id: true, fullName: true, avatarUrl: true, memberStatus: true, status: true } satisfies Prisma.UserSelect
type Person = Prisma.UserGetPayload<{ select: typeof personSelect }>
type Holder = { title: string; user: Person | null }

const titleOf = (position: string | null | undefined) => POSITION_LABEL[position as keyof typeof POSITION_LABEL] ?? 'Ban Chủ nhiệm'

/** Ban Chủ nhiệm đang giữ vai. Năm đang chạy chưa ghi lại danh sách nên phải đọc từ phân quyền. */
async function currentBoard(now: Date): Promise<Holder[]> {
  const users = await db.user.findMany({
    where: { roles: { some: { role: 'BOARD', ...activeRoleWhere(now) } } },
    select: { ...personSelect, faceCard: { select: { order: true } }, roles: { where: { role: 'BOARD', ...activeRoleWhere(now) }, select: { role: true, position: true, departmentId: true, department: { select: { name: true } } } } },
    orderBy: { id: 'asc' },
  })
  return users
    .sort((a, b) => compareRank(faceRank(a), faceRank(b)))
    .map(({ roles, faceCard: _card, ...user }) => ({ title: titleOf(roles[0]?.position), user }))
}

/** Mỗi điểm nhấn là `{ title, text }`; chỉ có `title` thì là một con số để kể nhanh, vd "17 bạn đầu tiên". */
function highlightsOf(json: Prisma.JsonValue) {
  return (Array.isArray(json) ? json : []).flatMap((item) => {
    const { title, text } = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
    return typeof title === 'string' && title.trim() ? [{ title, text: typeof text === 'string' && text.trim() ? text : null }] : []
  })
}

function factsOf(stats: YearStats, projects: number) {
  const facts: { value: string | number | null; label: string }[] = [
    { value: stats.members, label: 'bạn' },
    { value: projects || null, label: 'dự án' },
    { value: stats.programs, label: 'chương trình' },
    { value: stats.fanpagePosts, label: 'bài viết' },
  ]
  return facts.flatMap(({ value, label }) => (value ? [`${value} ${label}`] : []))
}

/** Năm đang chạy và các năm đã khép, mới nhất trước. Năm mới lên kế hoạch thì chưa có gì để kể. */
export async function listPublicYears(now = new Date()) {
  const [years, projects, planned] = await Promise.all([
    db.clubYear.findMany({
      where: { status: { in: ['RUNNING', 'CLOSED'] } },
      select: {
        ...statsYearSelect,
        tag: true,
        headline: true,
        highlights: true,
        officers: {
          where: { position: { in: ['CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC'] } },
          select: { position: true, user: { select: personSelect } },
          orderBy: [{ position: 'asc' }, { startsAt: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: { startYear: 'desc' },
    }),
    db.project.count({ where: { status: 'PUBLISHED', stage: { not: 'DONE' } } }),
    // Năm đã khép đếm theo dự án gắn trong kế hoạch của năm đó.
    db.yearProgram.findMany({ where: { projectId: { not: null }, status: { not: 'CANCELLED' }, project: { status: 'PUBLISHED' } }, distinct: ['year', 'projectId'], select: { year: true } }),
  ])
  const [stats, running] = await Promise.all([loadStats(db, years), years.some((year) => year.status === 'RUNNING') ? currentBoard(now) : []])
  const boards = years.map((year): Holder[] =>
    year.status === 'RUNNING' ? running : year.officers.map(({ position, user }) => ({ title: titleOf(position), user })),
  )

  const people = [...new Set(boards.flat().flatMap(({ user }) => (user && user.memberStatus !== 'LEFT' && user.status !== 'INACTIVE' ? [user.id] : [])))]
  const [names, photos] = await Promise.all([consentedSubjects('PUBLIC_NAME', people), consentedSubjects('PUBLIC_PHOTO', people)])
  const withPhoto = new Set(boards.flat().flatMap(({ user }) => (user?.avatarUrl && names.has(user.id) && photos.has(user.id) ? [user.id] : [])))
  const codes = new Map(await Promise.all([...withPhoto].map(async (id) => [id, await ensureShareCode(id)] as const)))

  return {
    items: years.map((year, index) => {
      const board = boards[index]!.map(({ title, user }) => {
        const shown = user && names.has(user.id) ? user : null
        const code = shown && codes.get(shown.id)
        return {
          title,
          fullName: shown?.fullName ?? null,
          avatarUrl: code ? avatarPath(code) : null,
        }
      })
      return {
        year: year.startYear,
        running: year.status === 'RUNNING',
        tag: year.tag,
        headline: year.headline,
        highlights: highlightsOf(year.highlights),
        facts: factsOf(stats.get(year.startYear)!, year.status === 'RUNNING' ? projects : planned.filter((program) => program.year === year.startYear).length),
        // Không còn ai để gọi tên thì bỏ cả hàng, ba chức danh trống không nói được gì.
        board: board.some((person) => person.fullName) ? board : [],
      }
    }),
  }
}
