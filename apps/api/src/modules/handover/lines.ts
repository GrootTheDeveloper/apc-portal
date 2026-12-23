import type { HandoverItemKind, OfficerPosition, Prisma, Role } from '../../db/generated/client.js'
import { effectiveRoleWindow } from '../accounts/privileged.js'
import { SEAT_LABEL } from '../accounts/roles.js'
import { DATA_REQUEST_DAYS } from '../overview/tasks.js'
import type { Client } from '../years/clubYears.js'

// Các dòng cần bàn giao, gom từ dữ liệu thật tới lúc lên lịch. Mỗi dòng có khóa `loại:mã` (cột refType, refId) nên lưu lại
// bao nhiêu lần cũng không ra hai dòng:
//   ROLE:CHAIR, ROLE:<mã ban>, ROLE:tech:<mã người đang giữ>; PROJECT:<mã>; ROUND:year (đợt tuyển của năm mới) hoặc ROUND:<mã>;
//   YEAR_PROGRAM:<mã>; YEAR_PLAN:plan; DATA_REQUEST:open; ASSET:<mã>; OTHER:<mã web tự sinh> cho việc gõ thêm.

const DAY = 24 * 3600 * 1000
const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
export const holderSelect = { ...personSelect, memberStatus: true } satisfies Prisma.UserSelect
type Holder = Prisma.UserGetPayload<{ select: typeof holderSelect }>
export type Person = Prisma.UserGetPayload<{ select: typeof personSelect }>
export const toPerson = ({ id, fullName, avatarUrl }: Person): Person => ({ id, fullName, avatarUrl })
/** Đã ra trường hoặc rời CLB mà vẫn còn giữ. */
export const hasLeft = (user: Holder | null) => user !== null && user.memberStatus !== 'ACTIVE' && user.memberStatus !== 'PAUSED'

export type Line = {
  key: string
  kind: HandoverItemKind
  title: string
  /** đang tới đâu; dòng đã lưu lúc lên lịch thì không có */
  state: string | null
  role: Role | null
  position: OfficerPosition | null
  departmentId: string | null
  from: Holder | null
  to: Person | null
  note: string | null
  oldRemovedAt: Date | null
}
type Source = Omit<Line, 'to' | 'note' | 'oldRemovedAt'> & { backup?: Person | null }

const STAGE = { BUILDING: 'Đang làm', COMING_SOON: 'Sắp mở', RUNNING: 'Đang chạy, có người dùng', DONE: 'Đã xong' }
const none = { role: null, position: null, departmentId: null, from: null }
const departmentName = (name: string) => name.replace(/^ban\s+/i, '')

async function roleSources(client: Client, now: Date): Promise<Source[]> {
  const [rows, departments] = await Promise.all([
    client.userRole.findMany({
      where: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER', 'TECH_ADMIN'] }, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
      select: { role: true, position: true, departmentId: true, user: { select: holderSelect } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    }),
    client.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
  ])
  const line = (ref: string, title: string, role: Role, extra: Partial<Source>): Source => ({ ...none, key: `ROLE:${ref}`, kind: 'ROLE', title, state: null, role, ...extra })
  return [
    ...(['CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC'] as const).map((position) =>
      line(position, SEAT_LABEL[position], 'BOARD', { position, from: rows.find((row) => row.role === 'BOARD' && row.position === position)?.user ?? null })),
    ...departments.map((department) =>
      line(department.id, `Trưởng ban ${departmentName(department.name)}`, 'DEPARTMENT_MANAGER', {
        position: 'DEPARTMENT_HEAD',
        departmentId: department.id,
        from: rows.find((row) => row.role === 'DEPARTMENT_MANAGER' && row.departmentId === department.id)?.user ?? null,
      })),
    ...rows.filter((row) => row.role === 'TECH_ADMIN').map((row) => line(`tech:${row.user.id}`, 'Quyền kỹ thuật', 'TECH_ADMIN', { from: row.user })),
  ]
}

async function taskSources(client: Client, year: number, now: Date): Promise<Source[]> {
  const [projects, rounds, programs, plan, requests] = await Promise.all([
    client.project.findMany({ where: { type: 'PROJECT', status: { not: 'ARCHIVED' }, stage: { not: 'DONE' } }, select: { id: true, title: true, stage: true, stageNote: true }, orderBy: [{ order: 'asc' }, { title: 'asc' }] }),
    client.recruitmentRound.findMany({ where: { status: { in: ['DRAFT', 'OPEN'] } }, select: { id: true, title: true, status: true, clubYear: true }, orderBy: [{ opensAt: 'asc' }, { id: 'asc' }] }),
    client.yearProgram.findMany({ where: { year, kind: 'PROGRAM', status: 'PLANNED', ownerId: null }, select: { id: true, title: true, month: true, eventId: true }, orderBy: [{ month: 'asc' }, { title: 'asc' }] }),
    client.clubYear.findUnique({ where: { startYear: year }, select: { planDocumentId: true } }),
    client.dataRequest.findMany({ where: { status: { in: ['NEW', 'PROCESSING'] } }, select: { createdAt: true }, orderBy: { createdAt: 'asc' } }),
  ])
  const line = (key: string, title: string, state: string): Source => ({ ...none, key, kind: 'TASK', title, state })
  const roundState = { DRAFT: 'Chưa mở', OPEN: 'Đang nhận đơn' }
  const next = rounds.find((round) => round.clubYear === year)
  const daysLeft = requests[0] && Math.ceil((requests[0].createdAt.getTime() + DATA_REQUEST_DAYS * DAY - now.getTime()) / DAY)
  return [
    line('ROUND:year', `Đợt tuyển ${year}-${year + 1}`, next ? roundState[next.status as 'DRAFT' | 'OPEN'] : 'Sắp mở'),
    ...rounds.filter((round) => round !== next).map((round) => line(`ROUND:${round.id}`, round.title, roundState[round.status as 'DRAFT' | 'OPEN'])),
    ...projects.map((project) => line(`PROJECT:${project.id}`, /^dự án/i.test(project.title) ? project.title : `Dự án ${project.title}`, project.stageNote || STAGE[project.stage])),
    ...programs.map((program) => line(`YEAR_PROGRAM:${program.id}`, program.title, `Tháng ${program.month.getUTCMonth() + 1}, ${program.eventId ? 'đã có buổi' : 'chưa tạo buổi'}`)),
    ...(plan?.planDocumentId ? [] : [line('YEAR_PLAN:plan', `Kế hoạch năm học ${year}-${year + 1}`, 'Chưa có tệp kế hoạch')]),
    ...(daysLeft === undefined ? [] : [line('DATA_REQUEST:open', `${requests.length} yêu cầu dữ liệu cá nhân`, daysLeft > 0 ? `Hạn gần nhất còn ${daysLeft} ngày` : 'Có yêu cầu đã quá hạn')]),
  ]
}

async function assetSources(client: Client): Promise<Source[]> {
  const rows = await client.sharedAsset.findMany({
    where: { archivedAt: null },
    select: { id: true, name: true, purpose: true, holder: { select: holderSelect }, backup: { select: holderSelect } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({ ...none, key: `ASSET:${row.id}`, kind: 'ASSET', title: row.name, state: row.purpose, from: row.holder, backup: hasLeft(row.backup) ? null : row.backup }))
}

export const itemSelect = {
  id: true,
  kind: true,
  title: true,
  role: true,
  position: true,
  departmentId: true,
  refType: true,
  refId: true,
  note: true,
  oldRemovedAt: true,
  acceptedAt: true,
  fromUser: { select: holderSelect },
  toUser: { select: personSelect },
} satisfies Prisma.HandoverItemSelect
export type Item = Prisma.HandoverItemGetPayload<{ select: typeof itemSelect }>
export const keyOf = (item: { refType: string | null; refId: string | null }) => `${item.refType}:${item.refId}`

/** Dòng gom được, ghép với người nhận và lời dặn đã lưu. Đồ chung chưa chọn thì gợi ý người nhận vai của người đang giữ. */
export async function draftLines(client: Client, year: number, items: Item[], now: Date): Promise<Line[]> {
  const [roles, tasks, assets] = await Promise.all([roleSources(client, now), taskSources(client, year, now), assetSources(client)])
  const saved = new Map(items.map((item) => [keyOf(item), item]))
  const merge = ({ backup: _backup, ...source }: Source): Line => {
    const item = saved.get(source.key)
    return { ...source, to: item?.toUser ?? null, note: item?.note ?? null, oldRemovedAt: item?.oldRemovedAt ?? null }
  }
  const roleLines = roles.map(merge)
  const suggest = ({ from, backup }: Source): Person | null => {
    const replaced = from && roleLines.find((line) => line.from?.id === from.id && line.to && line.to.id !== from.id)
    if (replaced) return replaced.to
    return from && !hasLeft(from) ? toPerson(from) : backup ? toPerson(backup) : null
  }
  const other = items.filter((item) => item.refType === 'OTHER').map((item): Line => ({ ...none, key: keyOf(item), kind: 'TASK', title: item.title, state: null, to: item.toUser, note: item.note, oldRemovedAt: null }))
  return [
    ...roleLines,
    ...tasks.map(merge),
    ...other,
    ...assets.map((asset) => {
      const line = merge(asset)
      return { ...line, to: line.to ?? suggest(asset) }
    }),
  ]
}
