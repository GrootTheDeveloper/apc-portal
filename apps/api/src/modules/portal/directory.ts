import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import type { Role } from '../../db/generated/enums.js'
import { notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { activeRoleWhere } from '../accounts/privileged.js'

/** Query danh bạ (OPS-11): tìm theo tên hoặc kỹ năng, lọc ban, Ban Chủ nhiệm, kỹ năng; không tìm theo email, MSSV, số Zalo. */
export const directoryQuerySchema = pageQuery.extend({
  q: z.string().trim().max(120).optional(),
  departmentId: z.string().trim().max(64).optional(),
  skill: z.string().trim().max(50).optional(),
  /** `1`: chỉ người đang giữ vai Ban Chủ nhiệm */
  board: z.literal('1').optional(),
  /** `newest`: tài khoản tạo gần nhất trước (Bảng tin); mặc định theo tên. */
  sort: z.enum(['name', 'newest']).optional(),
})

export const directoryParamsSchema = z.object({
  id: z.string().trim().min(1).max(64),
})

/** Danh bạ chỉ có người đang trong CLB, kể cả đang tạm nghỉ; cựu thành viên, người đã rời, tài khoản bị khóa hay đã ngừng thì không. */
export const directoryVisibleWhere: Prisma.UserWhereInput = {
  memberStatus: { in: ['ACTIVE', 'PAUSED'] },
  status: { notIn: ['LOCKED', 'INACTIVE'] },
}

const NEW_MEMBER_DAYS = 14

/** Ngày vào CLB nếu mới vào trong hai tuần, để hiện "Mới tham gia"; vào lâu rồi hoặc chưa rõ ngày thì null. */
export const newMemberSince = (joinedAt: Date | null, now: Date) =>
  joinedAt && joinedAt <= now && now.getTime() - joinedAt.getTime() < NEW_MEMBER_DAYS * 86_400_000 ? joinedAt : null

/** MEM-10: các trường danh bạ được phép. `phoneNumber` chỉ ra ngoài khi chính chủ bật `showZalo` (xem `toDirectoryMember`). */
function directorySelect(now: Date) {
  return {
    id: true,
    fullName: true,
    avatarUrl: true,
    cohort: true,
    skills: true,
    joinedAt: true,
    showZalo: true,
    phoneNumber: true,
    department: {
      select: { id: true, name: true, code: true },
    },
    roles: {
      where: { ...activeRoleWhere(now), role: { not: 'TESTER' } },
      select: {
        role: true,
        departmentId: true,
        department: { select: { id: true, name: true, code: true } },
      },
      orderBy: { startsAt: 'desc' },
    },
  } satisfies Prisma.UserSelect
}

type DirectoryRow = Prisma.UserGetPayload<{ select: ReturnType<typeof directorySelect> }>

export function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

function toDirectoryMember(row: DirectoryRow, now: Date) {
  const roles: {
    role: Role
    departmentId: string | null
    department: { id: string; name: string; code: string } | null
  }[] = [
    {
      role: 'MEMBER',
      departmentId: row.department?.id ?? null,
      department: row.department,
    },
    ...row.roles
      .filter((grant) => grant.role !== 'MEMBER')
      .map((grant) => ({
        role: grant.role,
        departmentId: grant.departmentId,
        department: grant.department,
      })),
  ]

  return {
    id: row.id,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl,
    cohort: row.cohort,
    department: row.department,
    roles,
    skills: normalizeStringList(row.skills),
    newSince: newMemberSince(row.joinedAt, now),
    zaloPhone: row.showZalo ? row.phoneNumber : null,
  }
}

/** Chữ thường không dấu, để gõ "thiet ke" vẫn ra "Thiết kế". */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll('đ', 'd')

/** Lọc theo chữ ở đây chứ không ở database: danh bạ chỉ vài chục tới vài trăm người, và cần so không dấu. */
async function memberIdsMatching(where: Prisma.UserWhereInput, q: string | undefined, skill: string | undefined) {
  const rows = await db.user.findMany({ where, select: { id: true, fullName: true, skills: true } })
  const text = plain(q ?? '')
  return rows
    .filter((row) => {
      const skills = normalizeStringList(row.skills)
      // Tên so từ đầu chữ: gõ "ha" ra Hà, Hải, không ra Nhật.
      const found = !text || ` ${plain(row.fullName)}`.includes(` ${text}`) || skills.some((item) => plain(item).includes(text))
      return found && (!skill || skills.some((item) => item.toLowerCase() === skill.toLowerCase()))
    })
    .map((row) => row.id)
}

export async function listDirectoryMembers(rawQuery: unknown, now = new Date()) {
  const query = directoryQuerySchema.parse(rawQuery ?? {})
  const scope: Prisma.UserWhereInput = {
    ...directoryVisibleWhere,
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.board ? { roles: { some: { role: 'BOARD', ...activeRoleWhere(now) } } } : {}),
  }
  const where = query.q || query.skill ? { ...scope, id: { in: await memberIdsMatching(scope, query.q, query.skill) } } : scope

  const [rows, total] = await db.$transaction([
    db.user.findMany({
      where,
      select: directorySelect(now),
      orderBy: query.sort === 'newest' ? [{ createdAt: 'desc' }, { id: 'asc' }] : [{ fullName: 'asc' }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    db.user.count({ where }),
  ])

  return toPage(rows.map((row) => toDirectoryMember(row, now)), total, query)
}

const TEAMMATES_SHOWN = 5

/** Hồ sơ của một bạn trong danh bạ. Không có buổi đã tham gia: mỗi người chỉ xem lịch sử của chính mình (docs/02 §8.3). */
export async function getDirectoryMember(rawParams: unknown, now = new Date()) {
  const { id } = directoryParamsSchema.parse(rawParams)
  const row = await db.user.findFirst({
    where: { id, ...directoryVisibleWhere },
    select: {
      ...directorySelect(now),
      className: true,
      tagline: true,
      links: true,
      coverUrl: true,
    },
  })
  if (!row) throw notFound('Tụi mình không tìm thấy bạn này trong danh bạ.')

  const departmentId = row.department?.id ?? '' // chưa vào ban thì không khớp ai
  const teammateWhere: Prisma.UserWhereInput = { ...directoryVisibleWhere, departmentId, id: { not: id } }
  const [projects, department, teammates, teammateTotal] = await Promise.all([
    memberProjects(id),
    db.department.findUnique({ where: { id: departmentId }, select: { jobDescriptionUrl: true } }),
    db.user.findMany({
      where: teammateWhere,
      select: { id: true, fullName: true, avatarUrl: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: TEAMMATES_SHOWN,
    }),
    db.user.count({ where: teammateWhere }),
  ])
  return {
    ...toDirectoryMember(row, now),
    className: row.className,
    tagline: row.tagline,
    links: row.links,
    coverUrl: row.coverUrl,
    jobDescriptionUrl: department?.jobDescriptionUrl ?? null,
    projects,
    teammates: { total: teammateTotal, items: teammates },
  }
}

/** Dự án người này đang làm, kèm phần việc. Người khác chỉ thấy dự án đã lên web; hồ sơ của chính mình có cả dự án chưa lên. */
export async function memberProjects(userId: string, own = false) {
  const rows = await db.projectMember.findMany({
    where: { userId, leftAt: null, project: { status: own ? { not: 'ARCHIVED' } : 'PUBLISHED' } },
    select: { part: true, project: { select: { id: true, title: true, slug: true, stage: true } } },
    orderBy: [{ project: { publishedAt: 'desc' } }, { projectId: 'asc' }],
  })
  return rows.map(({ part, project }) => ({ ...project, part }))
}

/** Số người ở từng ban, Ban Chủ nhiệm và 8 kỹ năng nhiều người có nhất (gộp không phân biệt hoa thường), cho hàng lọc nhanh. */
export async function getDirectoryFilters(now = new Date()) {
  const [rows, departments] = await Promise.all([
    db.user.findMany({
      where: directoryVisibleWhere,
      select: { departmentId: true, skills: true, roles: { where: { role: 'BOARD', ...activeRoleWhere(now) }, select: { id: true }, take: 1 } },
    }),
    db.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
  ])
  const tally = new Map<string, { name: string; count: number }>()
  for (const row of rows) {
    const own = new Map(normalizeStringList(row.skills).map((item) => [item.toLowerCase(), item]))
    for (const [lower, original] of own) {
      const entry = tally.get(lower) ?? { name: original, count: 0 }
      entry.count += 1
      tally.set(lower, entry)
    }
  }
  return {
    total: rows.length,
    board: rows.filter((row) => row.roles.length > 0).length,
    departments: departments.map((department) => ({ ...department, count: rows.filter((row) => row.departmentId === department.id).length })),
    items: [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi')).slice(0, 8),
  }
}
