import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { conflict } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { currentUser } from '../auth/rbac.js'
import { recordConsent } from '../consent/service.js'
import { cleanPhone, memberFields } from '../members/fields.js'
import { plain } from '../portal/directory.js'
import { splittable } from './merge.js'
import {
  accountWithEmail,
  assemble,
  canInvite,
  findByEmails,
  findContacts,
  guestStatus,
  loadPerson,
  lockPerson,
  log,
  nameOf,
  pendingApplication,
  type Person,
  placeOf,
  reach,
  REGULAR_VISITS,
} from './people.js'

type Tx = Prisma.TransactionClient

const GROUPS = { alumni: 'ALUMNI', guests: 'GUEST', partners: 'PARTNER' } as const
type Group = keyof typeof GROUPS

const STALE = 'Có người vừa sửa liên hệ này. Bạn tải lại để xem bản mới nhất nhé.'

/** Đợt đang nhận đơn, để mời khách quen. */
export const openRound = (now: Date, client: Tx | typeof db = db) =>
  client.recruitmentRound.findFirst({
    where: { status: 'OPEN', opensAt: { lte: now }, closesAt: { gt: now } },
    orderBy: [{ closesAt: 'asc' }, { id: 'asc' }],
    select: { id: true, closesAt: true },
  })

// ─── Danh sách ───────────────────────────────────────────────────────────────

const LED = /(chu nhiem|truong ban)/
const FILTERS = {
  alumni: {
    held_role: ({ user, contact }: Person) => !!user?.roles.length || LED.test(plain(contact?.pastRole ?? '')),
    can_talk: ({ contact }: Person) => !!contact?.helpWith.includes('TALK') && !contact.doNotContactAt,
  },
  guests: {
    not_invited: (person: Person) => guestStatus(person).status === 'NOT_INVITED',
    invited: (person: Person) => guestStatus(person).status === 'INVITED',
    applying: (person: Person) => guestStatus(person).status === 'APPLYING',
    applied_before: (person: Person) => guestStatus(person).status === 'APPLIED_BEFORE',
  },
  partners: {
    speaker: ({ contact }: Person) => contact?.partnerKind === 'SPEAKER',
    school: ({ contact }: Person) => contact?.partnerKind === 'SCHOOL',
    outside: ({ contact }: Person) => contact?.partnerKind === 'OUTSIDE',
  },
} satisfies Record<Group, Record<string, (person: Person) => boolean>>

const keysOf = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]]
const listQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  /** chỉ những người có góp mặt trong năm học này, 2026 là 2026-2027 */
  year: z.number().int().min(2000).max(2100).optional(),
})
const searchSchema = z.discriminatedUnion('group', [
  listQuery.extend({ group: z.literal('alumni'), filter: z.enum(keysOf(FILTERS.alumni)).optional() }),
  listQuery.extend({ group: z.literal('guests'), filter: z.enum(keysOf(FILTERS.guests)).optional() }),
  listQuery.extend({ group: z.literal('partners'), filter: z.enum(keysOf(FILTERS.partners)).optional() }),
])

/**
 * Khách quen: khách có mặt từ hai buổi, và người được thêm tay vào nhóm này. Ai đã vào CLB hoặc đã nằm ở nhóm khác thì
 * không tính nữa.
 */
async function loadGuests() {
  const regular = await db.eventRegistration.groupBy({
    by: ['guestEmail'],
    where: { userId: null, guestEmail: { not: null }, status: 'REGISTERED', attendanceStatus: 'PRESENT', event: { status: { not: 'CANCELLED' } } },
    _count: { _all: true },
    having: { guestEmail: { _count: { gte: REGULAR_VISITS } } },
  })
  const emails = [...new Set(regular.flatMap(({ guestEmail }) => guestEmail?.toLowerCase() ?? []))]
  const [added, known] = await Promise.all([findContacts({ groups: { has: 'GUEST' } }), findByEmails(emails)])
  const owned = new Set(known.flatMap(({ contact, user }) => [contact?.email, ...(contact?.otherEmails ?? []), user?.email, user?.contactEmail].flatMap((email) => email?.toLowerCase() ?? [])))
  // Dòng liên hệ tạo từ lúc mới tới một buổi (ghi nhớ hai người khác nhau, không liên hệ) thì chưa thuộc nhóm nào.
  const ungrouped = known.filter(({ contact, user }) => !user && contact!.groups.length === 0)
  const people = await assemble([...added, ...ungrouped, ...emails.filter((email) => !owned.has(email)).map((email) => ({ ref: email, contact: null, user: null, email }))])
  const all = people.flatMap((person) => person.emails)
  const members = await db.user.findMany({
    where: accountWithEmail(all),
    select: { email: true, contactEmail: true },
  })
  const joined = new Set(members.flatMap(({ email, contactEmail }) => [email.toLowerCase(), contactEmail?.toLowerCase()]))
  return (
    people
      .filter((person) => !person.user && !person.emails.some((email) => joined.has(email)) && !person.applications.some((row) => row.convertedUserId))
      // Chưa có dòng liên hệ thì dùng mã lượt giữ chỗ, không để email lên URL.
      .map((person) => (person.contact ? person : { ...person, ref: person.registrations[0]!.id }))
      .sort((a, b) => (b.visits[0]?.event.startAt.getTime() ?? 0) - (a.visits[0]?.event.startAt.getTime() ?? 0) || byName(a, b))
  )
}

const byName = (a: Person, b: Person) => nameOf(a).localeCompare(nameOf(b), 'vi') || a.ref.localeCompare(b.ref)
const KIND_ORDER = ['SPEAKER', 'OUTSIDE', 'SCHOOL', null]
const kindRank = ({ contact }: Person) => KIND_ORDER.indexOf(contact?.partnerKind ?? null)

async function loadGroup(group: Group) {
  if (group === 'guests') return loadGuests()
  const people = await assemble(await findContacts({ groups: { has: GROUPS[group] } }))
  return people.sort((a, b) => (group === 'partners' ? kindRank(a) - kindRank(b) : 0) || byName(a, b))
}

/** Số đếm trên hàng tab của trang danh sách thành viên. */
export async function countGroups() {
  const count = (group: 'ALUMNI' | 'PARTNER') => db.contact.count({ where: { groups: { has: group }, mergedIntoId: null } })
  const [alumni, partners, guests] = await Promise.all([count('ALUMNI'), count('PARTNER'), loadGuests()])
  return { alumni, guests: guests.length, partners }
}

const eventView = ({ id, title, startAt, location }: Person['helped'][number]['event']) => ({ id, title, startAt, location })

function toRow(person: Person) {
  const { contact, user } = person
  const { status, appliedYear } = guestStatus(person)
  const application = pendingApplication(person)
  const help = person.helped[0]
  return {
    id: person.ref,
    groups: contact?.groups.length || user ? (contact?.groups ?? []) : person.visits.length >= REGULAR_VISITS ? ['GUEST' as const] : [],
    fullName: nameOf(person),
    avatarUrl: user?.avatarUrl ?? null,
    ...reach(person),
    doNotContact: !!contact?.doNotContactAt,
    keepsContact: person.keepsContact,
    cohort: user?.cohort ?? contact?.cohort ?? null,
    major: user?.major ?? contact?.major ?? null,
    graduatedYear: contact?.graduatedYear ?? null,
    pastRole: contact?.pastRole ?? null,
    currentJob: contact?.currentJob ?? null,
    place: placeOf(person),
    partnerKind: contact?.partnerKind ?? null,
    keeper: contact?.keeper ?? null,
    visits: person.visits.length,
    lastVisitAt: person.visits[0]?.event.startAt ?? null,
    helped: person.helped.length,
    lastHelped: help ? { ...eventView(help.event), part: help.part } : null,
    status,
    appliedYear,
    invitedAt: status === 'INVITED' ? contact!.invitedAt : null,
    canInvite: canInvite(person),
    application: application ? { id: application.id, roundId: application.recruitmentRound.id } : null,
  }
}

/** Tìm không dấu theo tên, trường, chỗ làm, số Zalo, email. Người đã xin đừng liên hệ thì số và email không tìm ra được. */
function matches(person: Person, q: string) {
  const { contact, user } = person
  const { phoneNumber, email } = reach(person, { both: true })
  const text = [nameOf(person), placeOf(person), contact?.currentJob, contact?.pastRole, contact?.cohort ?? user?.cohort, contact?.major ?? user?.major, phoneNumber, email]
  // "0900 000 306" hay "+84 900 000 306" cũng ra đúng số đang lưu liền.
  const digits = /^[\d\s+.()-]{4,}$/.test(q) ? cleanPhone(q) : ''
  return plain(text.filter(Boolean).join(' ')).includes(plain(q)) || (!!digits && !!phoneNumber?.includes(digits))
}

const inYear = (person: Person, year: number) =>
  person.contact?.graduatedYear === year + 1 || [...person.visits, ...person.helped].some(({ event }) => schoolYearOf(event.startAt) === year)

/** Lọc ở đây chứ không ở database: mỗi nhóm chỉ vài chục tới vài trăm người, mà tình trạng ghép từ nhiều bảng. */
export async function searchContacts(rawInput: unknown, now = new Date()) {
  const query = searchSchema.parse(rawInput)
  const [group, round] = await Promise.all([loadGroup(query.group), query.group === 'guests' ? openRound(now) : null])
  const people = query.year === undefined ? group : group.filter((person) => inYear(person, query.year!))
  const filters: Record<string, (person: Person) => boolean> = FILTERS[query.group]
  const found = people.filter((person) => (!query.filter || filters[query.filter]!(person)) && (!query.q || matches(person, query.q)))
  const { skip, take } = pageArgs(query)
  return {
    ...toPage(found.slice(skip, skip + take).map(toRow), found.length, query),
    counts: { all: people.length, ...Object.fromEntries(Object.entries(filters).map(([key, test]) => [key, people.filter(test).length])) },
    openRound: round,
  }
}

// ─── Một người ───────────────────────────────────────────────────────────────

const RECENT = 6

/** Những lần góp mặt gần nhất: đi buổi, giúp CLB, nộp đơn; mới trước. */
function recentOf(person: Person) {
  return [
    ...person.visits.map((row) => ({ kind: 'VISIT' as const, id: row.id, at: row.event.startAt, title: row.event.title, location: row.event.location, part: row.userId ? 'MEMBER' : 'GUEST' })),
    ...person.helped.map(({ event, part }) => ({ kind: 'HELP' as const, id: event.id, at: event.startAt, title: event.title, location: event.location, part })),
    ...person.applications.map((row) => ({ kind: 'APPLICATION' as const, id: row.id, at: row.submittedAt, title: row.desiredDepartment?.name ?? null, location: null, part: row.status })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, RECENT)
}

export async function getContact(ref: string, now = new Date()) {
  const person = await loadPerson(ref)
  const { contact, user } = person
  const [round, merged, tenure] = await Promise.all([
    openRound(now),
    contact ? splittable(contact.id, now) : null,
    user ? db.certificate.findFirst({ where: { userId: user.id, kind: 'TENURE', revokedAt: null }, select: { code: true } }) : null,
  ])
  return {
    ...toRow(person),
    ...reach(person, { both: true }),
    /** có tài khoản thì tên, số Zalo, email sửa ở hồ sơ */
    userId: user?.id ?? null,
    note: contact?.note ?? null,
    helpWith: contact?.helpWith ?? [],
    /** null khi người này chưa có dòng liên hệ riêng */
    updatedAt: contact?.updatedAt ?? null,
    recent: recentOf(person),
    openRound: round,
    merged,
    certificateCode: tenure?.code ?? null,
  }
}

const optional = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} dài tối đa ${max} ký tự.`)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null))

const fields = z.object({
  fullName: memberFields.fullName.optional(),
  groups: z
    .array(z.enum(['ALUMNI', 'GUEST', 'PARTNER']))
    .min(1, 'Bạn chọn ít nhất một nhóm nhé.')
    .transform((groups) => [...new Set(groups)])
    .optional(),
  partnerKind: z.enum(['SPEAKER', 'SCHOOL', 'OUTSIDE'], { error: 'Bạn chọn loại đối tác nhé.' }).nullish(),
  phoneNumber: memberFields.phoneNumber,
  email: z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? null : value), memberFields.email.nullish()),
  affiliation: optional('Phần này', 160),
  cohort: optional('Khóa', 40),
  pastRole: optional('Việc từng làm', 160),
  currentJob: optional('Việc hiện tại', 120),
  helpWith: z
    .array(z.enum(['TALK', 'MENTOR', 'JUDGE']))
    .transform((items) => [...new Set(items)])
    .optional(),
  keeperId: z.string().trim().min(1).max(64).nullish(),
  note: optional('Ghi chú', 500),
})
const needsKind = { path: ['partnerKind'], message: 'Bạn chọn loại đối tác nhé.' }
const createSchema = fields
  .required({ fullName: true, groups: true })
  .refine(({ groups, partnerKind }) => !groups.includes('PARTNER') || !!partnerKind, needsKind)
const updateSchema = fields
  .extend({ updatedAt: z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }).nullable() })
  .refine(({ groups, partnerKind }) => !groups?.includes('PARTNER') || !!partnerKind, needsKind)

async function checkKeeper(tx: Tx, keeperId: string | null | undefined) {
  if (!keeperId) return
  const keeper = await tx.user.count({ where: { id: keeperId, memberStatus: 'ACTIVE' } })
  if (!keeper) throw fieldError('keeperId', 'Bạn chọn một bạn đang trong CLB giúp nhé.')
}

/** Mỗi email chỉ thuộc một người, kể cả email phụ và email của tài khoản. */
async function checkEmail(tx: Tx, email: string | null | undefined, ownId?: string) {
  if (!email) return
  const owner = (await findByEmails([email], tx)).find(({ contact }) => contact!.id !== ownId)
  if (owner) throw conflict(`Email này đang thuộc về ${owner.user?.fullName ?? owner.contact!.fullName}. Nếu là cùng một người, bạn dùng Gộp với người khác nhé.`, { field: 'email' })
  const member = await tx.user.findFirst({ where: accountWithEmail([email]), select: { fullName: true } })
  if (member) throw conflict(`Email này là của ${member.fullName}, bạn ấy đã có tài khoản rồi.`, { field: 'email' })
}

export async function createContact(request: FastifyRequest) {
  const input = createSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await checkEmail(tx, input.email)
    await checkKeeper(tx, input.keeperId)
    const { id } = await tx.contact.create({ data: defined({ ...input, partnerKind: input.groups.includes('PARTNER') ? input.partnerKind : null }) as Prisma.ContactUncheckedCreateInput, select: { id: true } })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_CREATE, id, { groups: input.groups })
    return { id }
  })
}

/** Ô không gửi thì bỏ hẳn, để Prisma giữ nguyên giá trị cũ. */
const defined = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined))

export async function updateContact(request: FastifyRequest, ref: string) {
  const { updatedAt, ...input } = updateSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const person = await lockPerson(tx, ref)
    const { contact } = person
    // Khách chưa có dòng liên hệ thì chưa có bản nào để so, và dòng vừa được tạo ngay trên.
    if (person.created ? updatedAt !== null : contact.updatedAt.getTime() !== Date.parse(updatedAt ?? '')) throw conflict(STALE)
    const touchesReach = input.email !== undefined || input.phoneNumber !== undefined
    if (person.user && (input.fullName !== undefined || touchesReach)) throw conflict('Bạn ấy có tài khoản, nên tên, email và số Zalo được sửa ở hồ sơ của bạn ấy.')
    if (contact.doNotContactAt && touchesReach) throw conflict('Bạn ấy đã nhờ CLB đừng liên hệ, nên tụi mình không đổi số Zalo và email.')

    const emailChanged = input.email !== undefined && input.email !== contact.email
    if (emailChanged) await checkEmail(tx, input.email, contact.id)
    if (input.keeperId !== contact.keeperId) await checkKeeper(tx, input.keeperId)
    const groups = input.groups ?? contact.groups
    const next = { ...input, ...(input.groups && !groups.includes('PARTNER') ? { partnerKind: null } : {}) }
    const changed = keysOf(next).filter((key) => next[key] !== undefined && JSON.stringify(next[key]) !== JSON.stringify(contact[key]))
    if (changed.length === 0) return { id: contact.id }
    await tx.contact.update({
      where: { id: contact.id },
      data: {
        ...defined(next),
        // Email cũ giữ lại làm email phụ, vì lịch sử buổi và đơn nối với người này bằng email.
        ...(emailChanged ? { otherEmails: [...new Set([...contact.otherEmails, ...(contact.email ? [contact.email] : [])])].filter((email) => email !== input.email) } : {}),
      } as Prisma.ContactUncheckedUpdateInput,
    })
    // Chỉ ghi tên ô đã đổi, không chép giá trị.
    await log(request, tx, AUDIT_ACTIONS.CONTACT_UPDATE, contact.id, { changedFields: changed })
    return { id: contact.id }
  })
}

/** Ghi đã mời nộp đơn vào đợt đang mở. Mời lại trong cùng đợt thì giữ nguyên lần mời đầu. */
export async function inviteContact(request: FastifyRequest, ref: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const round = await openRound(now, tx)
    if (!round) throw conflict('Hiện chưa có đợt tuyển nào đang nhận đơn nên tụi mình chưa mời được.')
    const person = await lockPerson(tx, ref)
    const { status } = guestStatus(person)
    if (status === 'STOPPED') throw conflict('Bạn ấy đã nhờ CLB đừng liên hệ, tụi mình tôn trọng điều đó nhé.')
    const joined = !!person.user || person.applications.some((row) => row.convertedUserId) || (await tx.user.count({ where: accountWithEmail(person.emails) })) > 0
    if (joined) throw conflict('Bạn ấy đã có tài khoản trong CLB rồi.')
    if (status === 'APPLYING') throw conflict('Bạn ấy đang nộp đơn rồi, không cần mời nữa.')
    if (!person.keepsContact) throw conflict('Bạn ấy chưa đồng ý cho CLB giữ liên hệ nên tụi mình chưa mời được.')
    if (status === 'INVITED' && person.contact.invitedRoundId === round.id) return { invitedAt: person.contact.invitedAt }
    if (!canInvite(person) && status !== 'INVITED') throw conflict('Bạn ấy đã nộp đơn trong đợt này và có kết quả rồi, nên tụi mình để dành lời mời cho đợt sau nhé.')
    await tx.contact.update({ where: { id: person.contact.id }, data: { invitedAt: now, invitedRoundId: round.id } })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_INVITE, person.contact.id, { roundId: round.id })
    return { invitedAt: now }
  })
}

const stopSchema = z.discriminatedUnion('stop', [
  z.object({ stop: z.literal(true) }),
  z.object({ stop: z.literal(false), reason: z.string().trim().min(3, 'Bạn ghi lý do giúp nhé, ít nhất 3 ký tự.').max(500, 'Lý do dài tối đa 500 ký tự.') }),
])

/** Bật hoặc gỡ "Không liên hệ". Bật thì API thôi trả số Zalo và email, nên mọi nút nhắn đều mất. */
export async function stopContact(request: FastifyRequest, ref: string, now = new Date()) {
  const input = stopSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const { contact } = await lockPerson(tx, ref)
    if (!!contact.doNotContactAt === input.stop) throw conflict(input.stop ? 'Bạn ấy đã được ghi là Không liên hệ rồi.' : 'Bạn ấy đang liên hệ được bình thường.')
    await tx.contact.update({ where: { id: contact.id }, data: { doNotContactAt: input.stop ? now : null } })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_STOP, contact.id, { stop: input.stop }, input.stop ? undefined : input.reason)
    return { id: contact.id, doNotContact: input.stop }
  })
}

const consentSchema = z.object({
  askedOn: z.iso.date('Bạn chọn ngày hỏi giúp tụi mình nhé.').refine((day) => day <= vnDay(new Date()), 'Ngày hỏi cần là hôm nay hoặc trước đó, bạn chọn lại nhé.'),
})

/** Bạn ấy trả lời qua Zalo là đồng ý cho CLB giữ liên hệ. Người có tài khoản thì tự bấm, không ai ghi thay (MEM-12). */
export async function recordKeepConsent(request: FastifyRequest, ref: string) {
  const { askedOn } = consentSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const person = await lockPerson(tx, ref)
    const { id, doNotContactAt } = person.contact
    if (person.user) throw conflict('Bạn ấy có tài khoản nên tự trả lời ở mục Quyền riêng tư, tụi mình không ghi thay được.')
    if (doNotContactAt) throw conflict('Bạn ấy đã nhờ CLB đừng liên hệ. Bạn cho liên hệ lại trước nhé.')
    if (person.keepsContact) throw conflict('Bạn ấy đã đồng ý từ trước rồi.')
    const askedById = currentUser(request).id
    await recordConsent(tx, { subjectType: 'CONTACT', subjectId: id, purpose: 'CONTACT_KEEP' }, { askedById, askedAt: startOfVnDay(askedOn), evidence: 'Hỏi qua Zalo' })
    await log(request, tx, AUDIT_ACTIONS.CONSENT_RECORD, id, { purposes: ['CONTACT_KEEP'], askedById, askedOn })
    return { id, keepsContact: true }
  })
}
