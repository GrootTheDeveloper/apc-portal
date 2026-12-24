import { randomBytes } from 'node:crypto'

import type { FastifyReply } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { MemberStatus, OfficerPosition, Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { loadWorks } from '../achievements/works.js'
import { consentedSubjects, hasActiveConsent } from '../consent/service.js'
import { type FilesContext, sendStoredFile } from '../files/service.js'
import { normalizeStringList } from '../portal/directory.js'
import { currentYear } from '../years/clubYears.js'
import { buildJourney, EMPTY_JOURNEY } from './journey.js'

// Những gương mặt khách xem được. Đồng ý được hỏi lại ở mỗi lần gọi, không lưu đệm: tắt là mất ngay (BR-20).

export const byCodeSchema = z.strictObject({ code: z.string().min(1).max(64) })

/** Chưa rời CLB, tài khoản chưa ngừng, gồm cả cựu thành viên; hoặc đã rời mà lúc rời đồng ý giữ lại trang của mình. */
const reachable: Prisma.UserWhereInput = {
  OR: [
    { memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } },
    { memberStatus: 'LEFT', statusChanges: { some: { action: 'LEAVE', handover: { path: ['publicProfile'], equals: 'KEEP' } } } },
  ],
}
/** Người đi trước: đã ra trường hoặc đã rời. Vai trong phân quyền không còn, chỉ đứng ở hàng riêng. */
const FORMER = ['ALUMNI', 'LEFT'] as const satisfies readonly MemberStatus[]
const isFormer = ({ memberStatus }: { memberStatus: MemberStatus }) => FORMER.some((status) => status === memberStatus)

/** Mã chia sẻ ngẫu nhiên, không tuần tự (10 ký tự base64url ~ 60 bit). */
export const newShareCode = () => randomBytes(8).toString('base64url').slice(0, 10)

/** Sinh mã lần đầu; hai request song song thì chỉ một bên ghi, bên kia đọc lại mã đã có. */
export async function ensureShareCode(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { shareCode: true } })
  if (user.shareCode) return user.shareCode
  await db.user.updateMany({ where: { id: userId, shareCode: null }, data: { shareCode: newShareCode() } })
  return (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { shareCode: true } })).shareCode!
}

/** Như `ensureShareCode` cho cả danh sách: một câu lệnh cho mọi người còn thiếu mã, người khác vừa sinh trước thì giữ mã của họ. */
export async function ensureShareCodes(users: { id: string; shareCode: string | null }[]) {
  const codes = new Map(users.flatMap((user) => (user.shareCode ? [[user.id, user.shareCode] as const] : [])))
  const missing = users.filter((user) => !user.shareCode).map((user) => user.id)
  if (missing.length === 0) return codes
  await db.$executeRaw`
    UPDATE users SET "shareCode" = fresh.code
    FROM unnest(${missing}::text[], ${missing.map(() => newShareCode())}::text[]) AS fresh(id, code)
    WHERE users.id = fresh.id AND users."shareCode" IS NULL`
  const filled = await db.user.findMany({ where: { id: { in: missing } }, select: { id: true, shareCode: true } })
  for (const user of filled) codes.set(user.id, user.shareCode!)
  return codes
}

export const avatarPath = (code: string) => `/api/public/members/${code}/avatar`
export const alumniPhotoPath = (cardId: string) => `/api/public/members/alumni/${cardId}/photo`

export const POSITION_LABEL: Partial<Record<OfficerPosition, string>> = {
  CHAIR: 'Chủ nhiệm',
  VICE_STANDING: 'Phó Chủ nhiệm thường trực',
  VICE_ACADEMIC: 'Phó Chủ nhiệm chuyên môn',
}
const POSITION_ORDER = Object.keys(POSITION_LABEL)

/** Tên ban có nơi lưu "Chuyên môn", có nơi lưu "Ban Chuyên môn". */
export const departmentTitle = (name: string) => (/^ban /i.test(name) ? name : `Ban ${name}`)

/** Phần của một người cần để ra vai hiện trên thẻ. */
export const titleSelect = (now: Date) =>
  ({
    departmentId: true,
    department: { select: { name: true } },
    roles: { where: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] }, ...activeRoleWhere(now) }, select: { role: true, position: true, departmentId: true, department: { select: { name: true } } } },
  }) satisfies Prisma.UserSelect

type Titled = Prisma.UserGetPayload<{ select: ReturnType<typeof titleSelect> }>

/** Vai lấy từ phân quyền: chức danh Ban Chủ nhiệm, hoặc "Trưởng ban". Thành viên thường là null. */
export function lockedTitle({ roles }: Pick<Titled, 'roles'>): string | null {
  const board = roles.find((grant) => grant.role === 'BOARD')
  if (board) return POSITION_LABEL[board.position ?? 'DEPARTMENT_HEAD'] ?? 'Ban Chủ nhiệm'
  return roles.length > 0 ? 'Trưởng ban' : null
}

/** Vai viết đủ, dùng khi đứng một mình: "Trưởng ban Truyền thông", "Tiểu ban Nội dung", "Ban Sự kiện". */
export function memberTitle(user: Titled & { faceCard?: { label: string | null } | null }): string | null {
  const locked = lockedTitle(user)
  if (locked === 'Trưởng ban') return `Trưởng ban ${(user.roles[0]!.department?.name ?? '').replace(/^ban /i, '')}`.trim()
  return locked ?? user.faceCard?.label ?? (user.department ? departmentTitle(user.department.name) : null)
}

/** Hàng Ban Chủ nhiệm theo chức danh, rồi thứ tự quản trị xếp, rồi trưởng ban trước. */
export function faceRank(user: Pick<Titled, 'roles'> & { faceCard: { order: number } | null }): [number, number, number] {
  const board = user.roles.find((grant) => grant.role === 'BOARD')
  const position = POSITION_ORDER.indexOf(board?.position ?? '')
  return [
    !board ? POSITION_ORDER.length + 1 : position < 0 ? POSITION_ORDER.length : position,
    user.faceCard?.order ?? Number.MAX_SAFE_INTEGER,
    user.roles.length > 0 ? 0 : 1,
  ]
}
export const compareRank = (a: readonly number[], b: readonly number[]) => a.map((value, index) => value - b[index]!).find((diff) => diff !== 0) ?? 0

/**
 * Thành viên và cựu thành viên có tài khoản đang đồng ý hiện tên, đã xếp thứ tự. Ảnh cần đồng ý ảnh; khóa, ngành, câu nói,
 * việc đang làm cần đồng ý hồ sơ. Không bao giờ lấy MSSV, email, số điện thoại.
 */
async function consentedMembers(extra: Prisma.UserWhereInput = {}, now = new Date()) {
  const names = await db.consentRecord.findMany({
    where: { subjectType: 'USER', purpose: 'PUBLIC_NAME', targetType: null, targetId: null, revokedAt: null },
    orderBy: [{ grantedAt: 'asc' }, { id: 'asc' }],
    select: { subjectId: true },
  })
  const ids = [...new Set(names.map((row) => row.subjectId))]
  if (ids.length === 0) return []

  const rows = await db.user.findMany({
    where: { AND: [reachable, { id: { in: ids } }, extra] },
    select: {
      ...titleSelect(now),
      id: true,
      fullName: true,
      memberStatus: true,
      shareCode: true,
      avatarUrl: true,
      avatarCutout: true,
      coverUrl: true,
      cohort: true,
      major: true,
      tagline: true,
      faceCard: { select: { order: true, label: true, link: true } },
    },
  })
  const codes = await ensureShareCodes(rows)
  const consentedAt = new Map(ids.map((id, index) => [id, index]))
  const shown = rows.map((row) => row.id)
  const [photos, profiles] = await Promise.all([consentedSubjects('PUBLIC_PHOTO', shown), consentedSubjects('PUBLIC_PROFILE', shown)])
  return rows
    .map((row) => ({ row, rank: [...faceRank(row), consentedAt.get(row.id)!] }))
    .sort((a, b) => compareRank(a.rank, b.rank))
    .map(({ row }) => {
      const shareCode = codes.get(row.id)!
      return { ...row, shareCode, photo: row.avatarUrl && photos.has(row.id) ? avatarPath(shareCode) : null, cover: row.coverUrl && photos.has(row.id) ? `/api/public/members/${shareCode}/cover` : null, hasProfile: profiles.has(row.id) }
    })
}
type Consented = Awaited<ReturnType<typeof consentedMembers>>[number]

/** Phần trong dự án đang làm, thay cho câu nói khi bạn ấy chưa viết gì. */
async function partsOf(userIds: string[]) {
  const rows = await db.projectMember.findMany({
    where: { userId: { in: userIds }, leftAt: null, part: { not: null }, project: { status: 'PUBLISHED', stage: { not: 'DONE' } } },
    select: { userId: true, part: true, project: { select: { title: true } } },
    orderBy: [{ project: { publishedAt: 'desc' } }, { projectId: 'asc' }],
  })
  // Dòng đầu của mỗi người là dự án mới nhất.
  return new Map(rows.reverse().map((row) => [row.userId, `${row.part}, ${row.project.title}`]))
}

const toFace = (row: Consented, work: string | null = null) => ({
  shareCode: row.shareCode,
  fullName: row.fullName,
  title: lockedTitle(row) ?? row.faceCard?.label ?? null,
  cohort: row.hasProfile ? row.cohort : null,
  major: row.hasProfile ? row.major : null,
  quote: row.hasProfile ? row.tagline : null,
  work: row.hasProfile ? work : null,
  avatarUrl: row.photo,
})

export const isBoard = (row: { roles: { role: string }[] }) => row.roles.some((grant) => grant.role === 'BOARD')

/** Hàng gương mặt ở trang chủ: Ban Chủ nhiệm đứng đầu. */
export async function listFeaturedMembers() {
  const rows = await consentedMembers({ memberStatus: { notIn: [...FORMER] } })
  return {
    items: rows.map((row) => {
      const { work: _work, ...face } = toFace(row)
      return { ...face, title: memberTitle(row), isBoard: isBoard(row) }
    }),
  }
}

/** Thẻ ghi vai cố vấn thì đứng ở mục Ban Cố vấn. */
export const isAdvisor = (row: { roles: { role: string }[]; faceCard: { label: string | null } | null }) => !isBoard(row) && /cố vấn/i.test(row.faceCard?.label ?? '')

/** Chưa ai được giao ghế trong nhiệm kỳ này thì hiện Ban Chủ nhiệm gần nhất đã ghi trong các năm học, kèm năm. */
export async function lastBoard<T extends { id: string }>(rows: T[]) {
  const seats = await db.clubYearOfficer.findMany({
    where: { position: { not: 'DEPARTMENT_HEAD' }, userId: { in: rows.map((row) => row.id) } },
    orderBy: { year: 'desc' },
    select: { year: true, position: true, userId: true },
  })
  const year = seats[0]?.year ?? null
  const people = seats
    .filter((seat) => seat.year === year)
    .sort((a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position))
    .map((seat) => ({ row: rows.find((row) => row.id === seat.userId)!, title: POSITION_LABEL[seat.position] ?? null }))
  return { year, people }
}

/** Trang Gương mặt: Ban Chủ nhiệm, Ban Cố vấn, từng ban, rồi những người đi trước. `memberCount` là số gộp, đếm cả người chưa đồng ý. */
export async function listPublicPeople() {
  const [rows, departments, counts, contacts] = await Promise.all([
    consentedMembers(),
    db.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, code: true, name: true, description: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    db.user.groupBy({ by: ['departmentId'], where: { memberStatus: 'ACTIVE' }, _count: true }),
    consentedContacts(),
  ])
  const current = rows.filter((row) => !isFormer(row))
  const parts = await partsOf(current.filter((row) => !row.tagline).map((row) => row.id))
  const face = (row: Consented) => toFace(row, parts.get(row.id))
  const seated = current.some((row) => row.roles.some((grant) => grant.role === 'BOARD' && grant.position))
  const last = seated ? { year: null, people: [] } : await lastBoard(current)
  const inLast = new Set(last.people.map(({ row }) => row.id))
  const advisors = current.filter((row) => isAdvisor(row) && !inLast.has(row.id))
  const others = current.filter((row) => !isBoard(row) && !isAdvisor(row) && !inLast.has(row.id))
  const known = new Set(departments.map((department) => department.id))
  const unplaced = others.filter((row) => !row.departmentId || !known.has(row.departmentId))

  return {
    memberCount: counts.reduce((sum, row) => sum + row._count, 0),
    board: [...last.people.map(({ row, title }) => ({ ...face(row), title })), ...current.filter((row) => isBoard(row) && !inLast.has(row.id)).map(face)],
    /** năm của Ban Chủ nhiệm đang hiện khi không phải nhiệm kỳ này */
    boardYear: last.year,
    advisors: advisors.map(face),
    departments: [
      ...departments.map(({ id, code, name, description }) => ({
        code,
        name,
        description: description ?? '',
        memberCount: counts.find((row) => row.departmentId === id)?._count ?? 0,
        items: others.filter((row) => row.departmentId === id).map(face),
      })),
      // Đã đồng ý mà chưa vào ban nào thì vẫn phải có mặt.
      ...(unplaced.length > 0 ? [{ code: 'chua-vao-ban', name: 'Cả nhà APC', description: 'Các bạn chưa vào ban nào.', memberCount: unplaced.length, items: unplaced.map(face) }] : []),
    ],
    alumni: [...(await alumniMembers(rows.filter(isFormer))), ...contacts]
      .sort((a, b) => a.order - b.order || a.fullName.localeCompare(b.fullName, 'vi'))
      .map(({ order: _order, ...item }) => item),
  }
}

/** Cựu thành viên có tài khoản: đồng ý và ảnh ở tài khoản, chuyện ngày trước và việc bây giờ ở bảng liên hệ. */
async function alumniMembers(rows: Consented[]) {
  const contacts = await db.contact.findMany({
    where: { userId: { in: rows.map((row) => row.id) } },
    select: { userId: true, pastRole: true, currentJob: true, quote: true },
  })
  return rows.map((row) => {
    const contact = contacts.find((item) => item.userId === row.id)
    return {
      ...toAlumnus({
        fullName: row.fullName,
        pastRole: row.faceCard?.label ?? contact?.pastRole ?? null,
        currentJob: contact?.currentJob ?? null,
        quote: row.tagline ?? contact?.quote ?? null,
        cohort: row.cohort,
        major: row.major,
        link: row.faceCard?.link ?? null,
      }, row.hasProfile),
      order: row.faceCard?.order ?? Number.MAX_SAFE_INTEGER,
      shareCode: row.shareCode as string | null,
      avatarUrl: row.photo,
    }
  })
}

type AlumnusInfo = Record<'pastRole' | 'currentJob' | 'quote' | 'cohort' | 'major' | 'link', string | null> & { fullName: string }

/** Tên và vai ngày trước đi cùng đồng ý tên; phần còn lại cần đồng ý hồ sơ. */
const toAlumnus = ({ fullName, pastRole, ...profile }: AlumnusInfo, hasProfile: boolean) => ({
  fullName,
  title: pastRole,
  ...(hasProfile ? profile : { currentJob: null, quote: null, cohort: null, major: null, link: null }),
})

/** Đồng ý ghi hộ chỉ dùng cho trang Gương mặt, nên có đối tượng riêng và không lan sang trang khác. */
export const FACES_TARGET = { targetType: 'FACES' } as const

/** Cựu thành viên không có tài khoản, đã trả lời đồng ý khi được hỏi. */
async function consentedContacts() {
  const consents = await db.consentRecord.findMany({
    where: { subjectType: 'CONTACT', ...FACES_TARGET, revokedAt: null, purpose: { in: ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] } },
    select: { subjectId: true, purpose: true },
  })
  const has = (id: string, purpose: string) => consents.some((row) => row.subjectId === id && row.purpose === purpose)
  const rows = await db.contact.findMany({
    where: {
      id: { in: consents.filter((row) => row.purpose === 'PUBLIC_NAME').map((row) => row.subjectId) },
      userId: null,
      mergedIntoId: null,
      groups: { has: 'ALUMNI' },
      faceCard: { isNot: null },
    },
    select: { id: true, fullName: true, pastRole: true, currentJob: true, quote: true, cohort: true, major: true, faceCard: { select: { id: true, order: true, label: true, link: true, photoFileId: true } } },
  })
  return rows.map(({ id, faceCard, ...contact }) => ({
    ...toAlumnus({ ...contact, pastRole: faceCard!.label ?? contact.pastRole, link: faceCard!.link }, has(id, 'PUBLIC_PROFILE')),
    order: faceCard!.order,
    shareCode: null as string | null,
    avatarUrl: faceCard!.photoFileId && has(id, 'PUBLIC_PHOTO') ? alumniPhotoPath(faceCard!.id) : null,
  }))
}

/**
 * Ban tổ chức của một buổi như khách thấy, trưởng ban đứng đầu: chỉ người đang đồng ý hiện tên, còn trong CLB và tài khoản chưa
 * ngừng. Người không hiện được thì không để lại dấu vết gì, kể cả con số.
 */
export async function eventOrganizerFaces(eventId: string) {
  const rows = await db.eventOrganizer.findMany({ where: { eventId }, orderBy: [{ isLead: 'desc' }, { label: 'asc' }, { userId: 'asc' }], select: { userId: true, label: true } })
  if (rows.length === 0) return []
  const people = await consentedMembers({ id: { in: rows.map((row) => row.userId) }, memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } })
  return rows.flatMap(({ userId, label }) => {
    const person = people.find((item) => item.id === userId)
    return person ? [{ userId, shareCode: person.shareCode, fullName: person.fullName, avatarUrl: person.photo, label }] : []
  })
}

/** Chức danh đã ghi theo năm học, mới nhất trước; một năm giữ hai ghế thì ghế Ban Chủ nhiệm đứng trước. */
async function officesOf(userId: string, now: Date) {
  const rows = await db.clubYearOfficer.findMany({
    where: { userId, year: { lte: schoolYearOf(now) }, OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
    orderBy: [{ year: 'desc' }, { position: 'asc' }, { id: 'asc' }],
    select: { year: true, position: true, department: { select: { name: true } } },
  })
  return rows.map(({ year, position, department }) => ({
    year,
    title: POSITION_LABEL[position] ?? `Trưởng ban ${(department?.name ?? '').replace(/^ban /i, '')}`.trim(),
  }))
}

/** Hành trình của một người đã đồng ý hồ sơ. */
async function journeyOf(person: Consented, offices: { year: number; title: string }[], now: Date) {
  const [user, works, memberships] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: person.id }, select: { joinedAt: true, showcasePins: true, showcaseHidden: true } }),
    loadWorks(person.id),
    db.clubYearMember.findMany({ where: { userId: person.id, department: { isNot: null } }, select: { year: true, department: { select: { name: true } } } }),
  ])
  const titles = new Map(offices.map(({ year, title }) => [year, title] as const).reverse())
  const departments = new Map(memberships.map(({ year, department }) => [year, departmentTitle(department!.name)]))
  if (!isFormer(person)) {
    const title = lockedTitle(person) ?? person.faceCard?.label ? memberTitle(person) : null
    // Từ 01/09 tới lúc sang năm có hai năm chưa khép: năm CLB đang khép và năm học mới.
    for (let year = Math.max(await currentYear(db, now), user.joinedAt ? schoolYearOf(user.joinedAt) : 0); year <= schoolYearOf(now); year++) {
      if (title) titles.set(year, title)
      if (person.department) departments.set(year, departmentTitle(person.department.name))
    }
  }
  return { joinedAt: user.joinedAt, journey: buildJourney(works, { pins: user.showcasePins, hidden: user.showcaseHidden, joinedAt: user.joinedAt, titles, departments }) }
}

const PEERS_SHOWN = 3

/** Trang của một người theo mã chia sẻ. Mọi trường hợp không hiện được đều là cùng một 404. */
export async function getPublicProfile(rawInput: unknown) {
  const { code } = byCodeSchema.parse(rawInput)
  const now = new Date()
  const [person] = await consentedMembers({ shareCode: code })
  if (!person) throw notFound('Tụi mình không tìm thấy hồ sơ này.')

  const alumnus = isFormer(person)
  const departmentId = person.departmentId ?? ''
  const offices = await officesOf(person.id, now)
  const [profile, department, peers, projects, history] = await Promise.all([
    person.hasProfile ? db.user.findUniqueOrThrow({ where: { id: person.id }, select: { skills: true, links: true } }) : null,
    alumnus ? null : db.department.findFirst({ where: { id: departmentId, status: 'ACTIVE' }, select: { code: true, name: true, description: true } }),
    alumnus ? [] : consentedMembers({ departmentId, id: { not: person.id }, memberStatus: { notIn: [...FORMER] } }),
    person.hasProfile
      ? db.projectMember.findMany({
          where: { userId: person.id, project: { status: 'PUBLISHED' } },
          select: { part: true, doneItems: true, leftAt: true, project: { select: { title: true, slug: true, stage: true, thumbnailUrl: true } } },
          orderBy: [{ project: { publishedAt: 'desc' } }, { projectId: 'asc' }],
        })
      : [],
    person.hasProfile ? journeyOf(person, offices, now) : { joinedAt: null, journey: EMPTY_JOURNEY },
  ])
  const { work: _work, ...face } = toFace(person)
  const [former] = alumnus ? await alumniMembers([person]) : []
  return {
    ...face,
    title: former ? former.title : memberTitle(person),
    isAlumnus: alumnus,
    coverUrl: person.cover,
    avatarCutout: person.photo !== null && person.avatarCutout,
    /** Chức danh gần nhất đã qua, chỉ khi giờ không giữ vai nào. */
    office: lockedTitle(person) ? null : (offices[0] ?? null),
    ...history,
    department: department && { ...department, description: department.description ?? '' },
    skills: normalizeStringList(profile?.skills),
    links: profile?.links ?? [],
    projects: projects.flatMap(({ part, leftAt, project }) => (leftAt || project.stage === 'DONE' ? [] : [{ ...project, part }])),
    doneItems: projects.flatMap((row) => row.doneItems),
    peers: peers.slice(0, PEERS_SHOWN).map((row) => {
      const { work: _unused, quote: _quote, ...peer } = toFace(row)
      return peer
    }),
  }
}

const imageCache = 'private, no-store'

/** Ảnh đại diện hoặc ảnh bìa công khai theo mã; 404 khi thiếu đồng ý ảnh hoặc tên, y như khi chưa có ảnh. */
export async function publicMemberImage(context: FilesContext, reply: FastifyReply, code: string, purpose: 'AVATAR' | 'COVER') {
  const user = await db.user.findFirst({ where: { shareCode: code, ...reachable }, select: { id: true, avatarUrl: true, coverUrl: true } })
  const url = purpose === 'AVATAR' ? user?.avatarUrl : user?.coverUrl
  const key = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO') => ({ subjectType: 'USER', subjectId: user?.id ?? '', purpose }) as const
  if (!url || !(await hasActiveConsent(key('PUBLIC_NAME'))) || !(await hasActiveConsent(key('PUBLIC_PHOTO')))) {
    throw notFound('Tụi mình không tìm thấy ảnh này.')
  }
  // Đường dẫn lưu dạng `/api/portal/files/<id>`; id tệp là đoạn cuối.
  const id = url.split('/').pop() ?? ''
  return sendStoredFile(context, reply, { id, purpose, visibility: 'INTERNAL', scanStatus: 'CLEAN' }, imageCache)
}

/** Ảnh cựu thành viên không có tài khoản, do Ban Chủ nhiệm tải lên hộ. */
export async function publicAlumniPhoto(context: FilesContext, reply: FastifyReply, cardId: string) {
  const card = await db.faceCard.findFirst({
    where: { id: cardId, photoFileId: { not: null }, contact: { userId: null, mergedIntoId: null, groups: { has: 'ALUMNI' } } },
    select: { photoFileId: true, contactId: true },
  })
  const granted = card
    ? await db.consentRecord.findMany({
        where: { subjectType: 'CONTACT', subjectId: card.contactId!, ...FACES_TARGET, revokedAt: null, purpose: { in: ['PUBLIC_NAME', 'PUBLIC_PHOTO'] } },
        distinct: ['purpose'],
        select: { purpose: true },
      })
    : []
  if (!card || granted.length < 2) throw notFound('Tụi mình không tìm thấy ảnh này.')
  return sendStoredFile(context, reply, { id: card.photoFileId!, purpose: 'AVATAR', visibility: 'INTERNAL' }, imageCache)
}
