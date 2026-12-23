import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { idsWith } from '../../lib/searchText.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { cleanPhone } from '../members/fields.js'
import { plain } from '../portal/directory.js'
import {
  type ContactRow,
  emailOf,
  ensureContact,
  findPeople,
  loadPair,
  loadPerson,
  lockPerson,
  log,
  nameOf,
  type Person,
  phoneOf,
  placeOf,
  reach,
  REGULAR_VISITS,
  studentIdOf,
} from './people.js'

// Gộp hai hồ sơ của một người (MEM-16). Hồ sơ được gộp chỉ bị ẩn và trỏ sang hồ sơ giữ lại; buổi, đơn, lời đồng ý nằm yên
// ở chỗ cũ rồi đọc chung, nên không mất gì và tách lại được.

const DAY = 86_400_000
export const SPLIT_DAYS = 30

// ─── Tìm và so ───────────────────────────────────────────────────────────────

const peopleSchema = z.object({ q: z.string().trim().max(100).default(''), except: z.string().trim().min(1).max(64) })
const FOUND = 8

const kindOf = ({ user, contact, registrations }: Person) => (user ? 'ACCOUNT' : (contact?.groups[0] ?? (registrations.length > 0 ? 'GUEST' : 'APPLICANT')))

const summaryOf = (person: Person) => ({
  id: person.ref,
  kind: kindOf(person),
  fullName: nameOf(person),
  avatarUrl: person.user?.avatarUrl ?? null,
  department: person.user?.department?.name ?? null,
  visits: person.visits.length,
  applications: person.applications.length,
})

const digitsOf = (value: string | null) => value?.replace(/\D/g, '') || null
const wordsOf = (person: Person) => plain(nameOf(person)).split(/\s+/)

/** Vì sao hai hồ sơ có vẻ là một người: chung số Zalo, chung MSSV, hoặc tên gần giống ("Quang Vinh", "Đặng Quang Vinh"). */
function sameSigns(a: Person, b: Person) {
  const same = (left: string | null, right: string | null) => !!left && left === right
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((left, right) => left.length - right.length) as [string[], string[]]
  return {
    phone: same(digitsOf(phoneOf(a)), digitsOf(phoneOf(b))),
    studentId: same(studentIdOf(a), studentIdOf(b)),
    name: short.length > 1 && long.slice(-short.length).join(' ') === short.join(' '),
  }
}

/** Hồ sơ khách và tài khoản lập sau đó có thể chung email mà vẫn là hai hồ sơ, nên email chỉ tính khi một bên chưa có hồ sơ nào. */
const onlyEmail = ({ contact, user }: Person) => !contact && !user
const samePerson = (a: Person, b: Person) =>
  a.ref === b.ref || (!!a.contact && a.contact.id === b.contact?.id) || (!!a.user && a.user.id === b.user?.id) || ((onlyEmail(a) || onlyEmail(b)) && a.emails.some((email) => b.emails.includes(email)))

const saidDifferent = (a: Person, b: Person) => !!(b.contact && a.contact?.notSameIds.includes(b.contact.id)) || !!(a.contact && b.contact?.notSameIds.includes(a.contact.id))

/** Chưa gõ gì thì gợi ý người có vẻ trùng; gõ rồi thì tìm theo tên, số Zalo hoặc email. */
export async function searchPeople(rawInput: unknown) {
  const { q, except } = peopleSchema.parse(rawInput)
  const self = await loadPerson(except)
  const phone = q ? (/^[\d\s+.()-]{6,}$/.test(q) ? cleanPhone(q) : null) : phoneOf(self)
  const email = q.includes('@') ? q : null
  const name = q ? (phone || email ? null : q) : nameOf(self).split(/\s+/).slice(-2).join(' ')
  const studentId = q ? null : studentIdOf(self)
  const like = (value: string) => ({ contains: value, mode: 'insensitive' as const })
  const named = async (from: Prisma.Sql, column: Prisma.Sql) => (name ? { id: { in: await idsWith(from, column, name) } } : null)
  const { sql } = Prisma
  const [guestNamed, applicantNamed, contactNamed, userNamed] = await Promise.all([
    named(sql`event_registrations t`, sql`t."guestFullName"`),
    named(sql`membership_applications t`, sql`t."applicantName"`),
    named(sql`contacts t`, sql`t."fullName"`),
    named(sql`users t`, sql`t."fullName"`),
  ])
  const some = <T>(...conditions: (T | false | null | '')[]) => ({ OR: conditions.filter(Boolean) as T[] })
  const limit = { take: 30, orderBy: { id: 'desc' as const } }

  const [registrations, applications] = await Promise.all([
    db.eventRegistration.findMany({
      where: { userId: null, guestEmail: { not: null }, ...some<Prisma.EventRegistrationWhereInput>(guestNamed, phone && { guestPhone: { contains: phone } }, email && { guestEmail: like(email) }, studentId && { guestStudentId: studentId }) },
      select: { id: true, guestEmail: true },
      distinct: ['guestEmail'],
      ...limit,
    }),
    db.membershipApplication.findMany({
      where: { convertedUserId: null, ...some<Prisma.MembershipApplicationWhereInput>(applicantNamed, phone && { phoneNumber: { contains: phone } }, email && { applicantEmail: like(email) }, studentId && { studentId }) },
      select: { id: true, applicantEmail: true },
      distinct: ['applicantEmail'],
      ...limit,
    }),
  ])
  const people = await findPeople({
    contacts: some<Prisma.ContactWhereInput>(contactNamed, phone && { phoneNumber: { contains: phone } }, email && { email: like(email) }),
    users: { memberStatus: { not: 'LEFT' }, ...some<Prisma.UserWhereInput>(userNamed, phone && { phoneNumber: { contains: phone } }, email && { contactEmail: like(email) }, studentId && { studentId }) },
    guests: [...registrations.map((row) => ({ ref: row.id, email: row.guestEmail!.toLowerCase() })), ...applications.map((row) => ({ ref: row.id, email: row.applicantEmail.toLowerCase() }))],
  })
  const found = people.filter((person) => !samePerson(person, self) && (q || (!saidDifferent(self, person) && Object.values(sameSigns(self, person)).some(Boolean))))
  return { items: found.slice(0, FOUND).map((person) => ({ ...summaryOf(person), same: sameSigns(self, person) })) }
}

/** Phần của một hồ sơ để đặt cạnh hồ sơ kia. */
function sideOf(person: Person) {
  const first = person.registrations.at(-1)?.registeredAt ?? person.applications.at(-1)?.submittedAt ?? null
  return {
    ...summaryOf(person),
    since: first,
    ...reach(person, { both: true }),
    place: placeOf(person),
    studentId: studentIdOf(person),
    doNotContact: !!person.contact?.doNotContactAt,
    updatedAt: person.contact?.updatedAt ?? null,
  }
}

const ONE_PERSON = 'Hai hồ sơ này đã là của cùng một người rồi.'
const TWO_ACCOUNTS = 'Hai bạn này đều có tài khoản riêng nên tụi mình không gộp được. Nếu có một tài khoản thừa, bạn khóa tài khoản đó là đủ nhé.'
const blockOf = (a: Person, b: Person) => (samePerson(a, b) ? ONE_PERSON : a.user && b.user ? TWO_ACCOUNTS : null)

/** Xem trước khi gộp: hai bên có gì, giống nhau ở đâu, có gộp được không. */
export async function comparePeople(refA: string, refB: string) {
  const [a, b] = await loadPair(refA, refB)
  return { a: sideOf(a), b: sideOf(b), same: sameSigns(a, b), blocked: blockOf(a, b) }
}

// ─── Gộp ─────────────────────────────────────────────────────────────────────

const refSchema = z.string().trim().min(1).max(64)
const pairSchema = z.object({ a: refSchema, b: refSchema })
const seenSchema = z.iso.datetime().nullable()
const side = z.enum(['a', 'b'])
const mergeSchema = pairSchema.extend({
  keep: z.object({ fullName: side, email: side, phoneNumber: side }),
  /** `updatedAt` của hai bên lúc xem trước */
  seen: z.object({ a: seenSchema, b: seenSchema }),
})

/** Khóa hai dòng theo thứ tự mã, để hai người gộp cùng một cặp theo hai chiều không khóa chéo nhau. */
async function lockPair(tx: Prisma.TransactionClient, refA: string, refB: string) {
  const [a, b] = await loadPair(refA, refB, tx)
  const blocked = blockOf(a, b)
  if (blocked) throw conflict(blocked)
  // Dòng còn thiếu cũng tạo theo một thứ tự, vì hai lượt tạo cùng email phải chờ nhau.
  const made = new Map<Person, string>()
  for (const person of [a, b].sort((x, y) => (x.emails[0] ?? '').localeCompare(y.emails[0] ?? ''))) made.set(person, (await ensureContact(tx, person)).id)
  const ids = [made.get(a)!, made.get(b)!] as const
  await tx.$queryRaw`SELECT id FROM contacts WHERE id IN (${ids[0]}, ${ids[1]}) ORDER BY id FOR UPDATE`
  const locked = await loadPair(ids[0], ids[1], tx)
  if (locked[0].contact!.id !== ids[0] || locked[1].contact!.id !== ids[1]) throw conflict('Một trong hai hồ sơ vừa được gộp với người khác. Bạn tải lại để xem nhé.')
  return { a: { ...locked[0], contact: locked[0].contact!, created: !a.contact }, b: { ...locked[1], contact: locked[1].contact!, created: !b.contact } }
}

const MERGED_FIELDS = [
  'groups', 'partnerKind', 'fullName', 'email', 'otherEmails', 'phoneNumber', 'affiliation', 'cohort', 'major', 'graduatedYear', 'pastRole', 'currentJob', 'currentCity', 'quote',
  'helpWith', 'answeredAt', 'note', 'keeperId', 'invitedAt', 'invitedRoundId', 'doNotContactAt',
] as const satisfies readonly (keyof ContactRow)[]
type MergedFields = Pick<ContactRow, (typeof MERGED_FIELDS)[number]>
const pick = (row: ContactRow) => Object.fromEntries(MERGED_FIELDS.map((field) => [field, row[field]])) as MergedFields
const union = <T>(...lists: T[][]) => [...new Set(lists.flat())]

type Side = Person & { contact: ContactRow }

/** Giá trị của hồ sơ giữ lại sau khi gộp: ô được chọn theo ý người gộp, ô khác thì bên giữ lại trước, thiếu mới lấy bên kia. */
function mergedValues(target: Side, source: Side, chosen: { fullName: Side; email: Side; phoneNumber: Side }): MergedFields {
  const [t, s] = [target.contact, source.contact]
  const email = target.user ? null : (emailOf(chosen.email) ?? emailOf(target) ?? emailOf(source))
  const notes = union([t.note, s.note].filter((note): note is string => !!note))
  const latestInvite = [t, s].filter((row) => row.invitedAt).sort((x, y) => y.invitedAt!.getTime() - x.invitedAt!.getTime())[0]
  const groups = union(t.groups, s.groups)
  return {
    // Chung hai lượt lẻ thành khách quen.
    groups: !target.user && target.visits.length + source.visits.length >= REGULAR_VISITS ? union(groups, ['GUEST' as const]) : groups,
    partnerKind: t.partnerKind ?? s.partnerKind,
    fullName: target.user ? t.fullName : nameOf(chosen.fullName),
    email,
    otherEmails: union(target.emails, source.emails).filter((value) => value !== email && ![target.user?.email, target.user?.contactEmail].includes(value)),
    phoneNumber: target.user ? t.phoneNumber : (phoneOf(chosen.phoneNumber) ?? phoneOf(target) ?? phoneOf(source)),
    affiliation: t.affiliation ?? s.affiliation,
    cohort: t.cohort ?? s.cohort,
    major: t.major ?? s.major,
    graduatedYear: t.graduatedYear ?? s.graduatedYear,
    pastRole: t.pastRole ?? s.pastRole,
    currentJob: t.currentJob ?? s.currentJob,
    currentCity: t.currentCity ?? s.currentCity,
    quote: t.quote ?? s.quote,
    helpWith: union(t.helpWith, s.helpWith),
    answeredAt: t.answeredAt ?? s.answeredAt,
    note: notes.join('\n') || null,
    keeperId: t.keeperId ?? s.keeperId,
    invitedAt: latestInvite?.invitedAt ?? null,
    invitedRoundId: latestInvite?.invitedRoundId ?? null,
    // Một bên đã xin đừng liên hệ thì cả hồ sơ chung cũng vậy.
    doNotContactAt: t.doNotContactAt ?? s.doNotContactAt,
  }
}

type Backup = { before: MergedFields; after: MergedFields; sourceEmail: string | null }

export async function mergeContacts(request: FastifyRequest, now = new Date()) {
  const input = mergeSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const { a, b } = await lockPair(tx, input.a, input.b)
    for (const [person, seen] of [[a, input.seen.a], [b, input.seen.b]] as const) {
      if (person.created ? seen !== null : person.contact.updatedAt.getTime() !== Date.parse(seen ?? '')) throw conflict('Có người vừa sửa một trong hai hồ sơ. Bạn tải lại rồi so lại giúp nhé.')
    }
    // Người có tài khoản, rồi tới người đang có thẻ Gương mặt, là bên giữ lại: hai thứ đó không dời sang hồ sơ khác được.
    const [target, source] = b.user || (!a.user && b.contact.faceCard && !a.contact.faceCard) ? [b, a] : [a, b]
    const sides = { a, b }
    const after = mergedValues(target, source, { fullName: sides[input.keep.fullName], email: sides[input.keep.email], phoneNumber: sides[input.keep.phoneNumber] })
    const backup: Backup = { before: pick(target.contact), after, sourceEmail: source.contact.email }
    // Ghi bên được gộp trước để nhả email, vì mỗi email chỉ nằm ở một dòng.
    await tx.contact.update({ where: { id: source.contact.id }, data: { email: null, mergedIntoId: target.contact.id, mergedAt: now, mergeBackup: backup as unknown as Prisma.InputJsonValue } })
    await tx.contact.update({ where: { id: target.contact.id }, data: after })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_MERGE, target.contact.id, { mergedId: source.contact.id, keptFrom: input.keep })
    return { id: target.contact.id }
  })
}

/** Ghi nhớ hai hồ sơ là hai người khác nhau, để không gợi ý gộp nữa. */
export async function markDifferent(request: FastifyRequest) {
  const input = pairSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const { a, b } = await lockPair(tx, input.a, input.b)
    await tx.contact.update({ where: { id: a.contact.id }, data: { notSameIds: union(a.contact.notSameIds, [b.contact.id]) } })
    await tx.contact.update({ where: { id: b.contact.id }, data: { notSameIds: union(b.contact.notSameIds, [a.contact.id]) } })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_NOT_SAME, a.contact.id, { otherId: b.contact.id })
    return { ok: true }
  })
}

// ─── Tách lại ────────────────────────────────────────────────────────────────

const lastMerged = (client: Prisma.TransactionClient | typeof db, contactId: string) =>
  client.contact.findFirst({ where: { mergedIntoId: contactId }, orderBy: [{ mergedAt: 'desc' }, { id: 'desc' }], select: { id: true, fullName: true, mergedAt: true, mergeBackup: true, otherEmails: true } })

const splitUntil = (mergedAt: Date) => new Date(mergedAt.getTime() + SPLIT_DAYS * DAY)

/** Lần gộp gần nhất còn tách được, kèm hạn; null là không có. */
export async function splittable(contactId: string, now: Date) {
  const merged = await lastMerged(db, contactId)
  if (!merged?.mergedAt || splitUntil(merged.mergedAt) <= now) return null
  return { id: merged.id, fullName: merged.fullName, until: splitUntil(merged.mergedAt) }
}

/** `mergedId`: lần gộp đang thấy trên màn, để hai người cùng bấm thì lượt sau không tách nhầm lần gộp trước đó. */
const splitSchema = z.object({ mergedId: refSchema.optional() })

/** Tách lần gộp gần nhất. Ô nào được sửa sau khi gộp thì giữ bản đã sửa. */
export async function splitContact(request: FastifyRequest, ref: string, now = new Date()) {
  const { mergedId } = splitSchema.parse(request.body ?? {})
  return db.$transaction(async (tx) => {
    const { contact } = await lockPerson(tx, ref)
    const source = await lastMerged(tx, contact.id)
    if (!source?.mergedAt || !source.mergeBackup) throw notFound('Hồ sơ này chưa gộp với ai nên không có gì để tách.')
    if (mergedId && mergedId !== source.id) throw conflict('Lần gộp này vừa được tách rồi. Bạn tải lại để xem nhé.')
    if (splitUntil(source.mergedAt) <= now) throw conflict(`Đã quá ${SPLIT_DAYS} ngày kể từ lúc gộp nên tụi mình không tách lại được nữa.`)
    const { before, after, sourceEmail } = source.mergeBackup as unknown as Backup
    const untouched = (field: keyof MergedFields) => JSON.stringify(contact[field]) === JSON.stringify(after[field])
    const restored: Partial<MergedFields> = Object.fromEntries(MERGED_FIELDS.filter(untouched).map((field) => [field, before[field]]))
    // Email của người được tách ra luôn về lại với người đó; email thêm sau khi gộp thì ở lại đây.
    if (contact.email === sourceEmail) restored.email = before.email
    const email = restored.email === undefined ? contact.email : restored.email
    restored.otherEmails = contact.otherEmails.filter((value) => value !== email && value !== sourceEmail && !source.otherEmails.includes(value))
    await tx.contact.update({ where: { id: contact.id }, data: restored as Prisma.ContactUncheckedUpdateInput })
    await tx.contact.update({
      where: { id: source.id },
      data: {
        email: sourceEmail,
        mergedIntoId: null,
        mergedAt: null,
        mergeBackup: Prisma.DbNull,
        // Xin đừng liên hệ trong lúc còn chung hồ sơ thì áp dụng cho cả hai.
        ...(untouched('doNotContactAt') ? {} : { doNotContactAt: contact.doNotContactAt }),
      },
    })
    await log(request, tx, AUDIT_ACTIONS.CONTACT_SPLIT, contact.id, { splitId: source.id })
    return { id: contact.id, otherId: source.id }
  })
}
