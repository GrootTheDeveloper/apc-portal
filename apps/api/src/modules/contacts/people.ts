import type { FastifyRequest } from 'fastify'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { notFound } from '../../lib/errors.js'
import { audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'

// Một người quanh CLB ghép từ nhiều nơi: dòng liên hệ, tài khoản, lượt giữ chỗ của khách và đơn vào CLB. Khách và ứng viên
// nối với liên hệ bằng email, nên gộp hai hồ sơ chỉ là thêm email, không sửa lịch sử.

type Client = Prisma.TransactionClient | typeof db

export const contactSelect = {
  id: true,
  groups: true,
  partnerKind: true,
  userId: true,
  fullName: true,
  email: true,
  otherEmails: true,
  phoneNumber: true,
  affiliation: true,
  cohort: true,
  major: true,
  graduatedYear: true,
  pastRole: true,
  currentJob: true,
  currentCity: true,
  quote: true,
  helpWith: true,
  answeredAt: true,
  note: true,
  keeperId: true,
  keeper: { select: { id: true, fullName: true } },
  invitedAt: true,
  invitedRoundId: true,
  invitedRound: { select: { status: true } },
  doNotContactAt: true,
  notSameIds: true,
  mergedIntoId: true,
  updatedAt: true,
  faceCard: { select: { id: true } },
} satisfies Prisma.ContactSelect

const userSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
  email: true,
  contactEmail: true,
  phoneNumber: true,
  studentId: true,
  className: true,
  cohort: true,
  major: true,
  memberStatus: true,
  department: { select: { name: true } },
  roles: { where: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] }, status: { not: 'PENDING' } }, select: { id: true }, take: 1 },
} satisfies Prisma.UserSelect

const registrationSelect = {
  id: true,
  userId: true,
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  guestFullName: true,
  guestEmail: true,
  guestPhone: true,
  guestKind: true,
  guestSchool: true,
  guestClass: true,
  guestStudentId: true,
  event: { select: { id: true, title: true, startAt: true, location: true, status: true } },
} satisfies Prisma.EventRegistrationSelect

const applicationSelect = {
  id: true,
  applicantName: true,
  applicantEmail: true,
  phoneNumber: true,
  studentId: true,
  status: true,
  submittedAt: true,
  convertedUserId: true,
  desiredDepartment: { select: { name: true } },
  recruitmentRound: { select: { id: true, status: true, clubYear: true } },
} satisfies Prisma.MembershipApplicationSelect

const helpSelect = {
  contactId: true,
  part: true,
  event: { select: { id: true, title: true, startAt: true, location: true, status: true } },
} satisfies Prisma.EventContactSelect

export type ContactRow = Prisma.ContactGetPayload<{ select: typeof contactSelect }>
type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>
type RegistrationRow = Prisma.EventRegistrationGetPayload<{ select: typeof registrationSelect }>
type ApplicationRow = Prisma.MembershipApplicationGetPayload<{ select: typeof applicationSelect }>
type HelpRow = Prisma.EventContactGetPayload<{ select: typeof helpSelect }>

/** Điểm bắt đầu để ghép một người; `ref` là mã dùng trên URL. */
type Seed = { ref: string; contact: ContactRow | null; user: UserRow | null; email: string | null }
export type Person = Seed & {
  /** mọi email của người này, chữ thường */
  emails: string[]
  registrations: RegistrationRow[]
  /** các lượt có mặt, buổi mới trước */
  visits: RegistrationRow[]
  /** đơn mới trước */
  applications: ApplicationRow[]
  /** các buổi đã giúp CLB, mới trước */
  helped: HelpRow[]
  /** đã cho CLB giữ liên hệ */
  keepsContact: boolean
}

const isEmail = (value: string | null | undefined): value is string => !!value
const emailsOf = ({ contact, user, email }: Seed) => [
  ...new Set([contact?.email, ...(contact?.otherEmails ?? []), user?.email, user?.contactEmail, email].filter(isEmail).map((value) => value.toLowerCase())),
]

/** Hồ sơ đã gộp vào từng liên hệ, kể cả gộp nhiều lần: buổi đã giúp và lời đồng ý vẫn nằm ở hồ sơ cũ. */
async function mergedIds(client: Client, ids: string[]) {
  const rootOf = new Map(ids.map((id) => [id, id]))
  for (let level = ids; level.length > 0; ) {
    const rows = await client.contact.findMany({ where: { mergedIntoId: { in: level } }, select: { id: true, mergedIntoId: true } })
    level = rows.filter(({ id }) => !rootOf.has(id)).map(({ id }) => id)
    for (const { id, mergedIntoId } of rows) if (!rootOf.has(id)) rootOf.set(id, rootOf.get(mergedIntoId!)!)
  }
  return rootOf
}

/** Ghép đủ lịch sử cho nhiều người một lượt; số truy vấn không tăng theo số người. */
export async function assemble(seeds: Seed[], client: Client = db): Promise<Person[]> {
  const people = seeds.map((seed) => ({ ...seed, emails: emailsOf(seed) }))
  const emails = [...new Set(people.flatMap((person) => person.emails))]
  const userIds = people.flatMap(({ user }) => user?.id ?? [])
  const rootOf = await mergedIds(client, people.flatMap(({ contact }) => contact?.id ?? []))
  const contactIds = [...rootOf.keys()]
  const [registrations, applications, helped] = await Promise.all([
    client.eventRegistration.findMany({
      where: { OR: [{ userId: { in: userIds } }, { guestEmail: { in: emails, mode: 'insensitive' } }] },
      select: registrationSelect,
      orderBy: [{ event: { startAt: 'desc' } }, { id: 'desc' }],
    }),
    client.membershipApplication.findMany({
      where: { OR: [{ convertedUserId: { in: userIds } }, { applicantEmail: { in: emails, mode: 'insensitive' } }] },
      select: applicationSelect,
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    }),
    client.eventContact.findMany({
      where: { contactId: { in: contactIds }, event: { status: { not: 'CANCELLED' } } },
      select: helpSelect,
      orderBy: [{ event: { startAt: 'desc' } }, { eventId: 'desc' }],
    }),
  ])
  const consents = await client.consentRecord.findMany({
    where: {
      purpose: 'CONTACT_KEEP',
      revokedAt: null,
      OR: [
        { subjectType: 'CONTACT', subjectId: { in: contactIds } },
        { subjectType: 'USER', subjectId: { in: userIds } },
        { subjectType: 'EVENT_REGISTRATION', subjectId: { in: registrations.map(({ id }) => id) } },
      ],
    },
    select: { subjectId: true },
  })
  const kept = new Set(consents.map(({ subjectId }) => subjectId))

  const byEmail = new Map(people.flatMap((person, index) => person.emails.map((email) => [email, index] as const)))
  const byUser = new Map(people.flatMap(({ user }, index) => (user ? [[user.id, index] as const] : [])))
  const byContact = new Map(people.flatMap(({ contact }, index) => (contact ? [[contact.id, index] as const] : [])))
  const full: Person[] = people.map((person) => ({
    ...person,
    registrations: [],
    visits: [],
    applications: [],
    helped: [],
    keepsContact: !!person.user && kept.has(person.user.id),
  }))
  for (const row of registrations) {
    const person = full[byUser.get(row.userId ?? '') ?? byEmail.get(row.guestEmail?.toLowerCase() ?? '') ?? -1]
    if (!person) continue
    person.registrations.push(row)
    if (row.status === 'REGISTERED' && row.attendanceStatus === 'PRESENT' && row.event.status !== 'CANCELLED') person.visits.push(row)
    if (kept.has(row.id)) person.keepsContact = true
  }
  for (const row of applications) full[byUser.get(row.convertedUserId ?? '') ?? byEmail.get(row.applicantEmail.toLowerCase()) ?? -1]?.applications.push(row)
  for (const row of helped) full[byContact.get(rootOf.get(row.contactId)!) ?? -1]?.helped.push(row)
  for (const [id, root] of rootOf) if (kept.has(id)) full[byContact.get(root)!]!.keepsContact = true
  return full
}

const seedOf = (contact: ContactRow & { user: UserRow | null }): Seed => ({ ref: contact.id, contact, user: contact.user, email: null })
const withUser = { ...contactSelect, user: { select: userSelect } } satisfies Prisma.ContactSelect

/** Các liên hệ khớp điều kiện; hồ sơ đã gộp vào người khác thì bỏ. */
export async function findContacts(where: Prisma.ContactWhereInput, client: Client = db) {
  return (await client.contact.findMany({ where: { AND: [where, { mergedIntoId: null }] }, select: withUser })).map(seedOf)
}

// Email liên hệ do chủ tài khoản tự gõ nên có thể còn chữ hoa.
export const accountWithEmail = (emails: string[]) =>
  ({ OR: [{ email: { in: emails, mode: 'insensitive' } }, { contactEmail: { in: emails, mode: 'insensitive' } }] }) satisfies Prisma.UserWhereInput
const ownsEmail = (emails: string[]) => ({
  OR: [{ email: { in: emails } }, { otherEmails: { hasSome: emails } }, { user: accountWithEmail(emails) }] satisfies Prisma.ContactWhereInput[],
})
export const findByEmails = (emails: string[], client: Client = db) => findContacts(ownsEmail(emails), client)

/** Nhiều người một lượt từ kết quả tìm ở bốn bảng: liên hệ, tài khoản, và email của khách hay ứng viên kèm mã để mở. */
export async function findPeople({ contacts, users, guests }: { contacts: Prisma.ContactWhereInput; users: Prisma.UserWhereInput; guests: { ref: string; email: string }[] }) {
  const accounts = await db.user.findMany({ where: users, select: userSelect, take: 30, orderBy: { id: 'desc' } })
  const emails = guests.map(({ email }) => email)
  const seeds = await findContacts({ OR: [contacts, { userId: { in: accounts.map(({ id }) => id) } }, ...ownsEmail(emails).OR] })
  for (const user of accounts) if (!seeds.some((seed) => seed.user?.id === user.id)) seeds.push({ ref: user.id, contact: null, user, email: null })
  for (const { ref, email } of guests) if (!seeds.some((seed) => emailsOf(seed).includes(email))) seeds.push({ ref, contact: null, user: null, email })
  return assemble(seeds)
}

const PERSON_MISSING = 'Tụi mình không tìm thấy người này.'

/** `ref` là mã của liên hệ, tài khoản, lượt giữ chỗ của khách hoặc đơn: màn nào cũng mở được đúng người mà không đưa email lên URL. */
async function findSeed(ref: string, client: Client): Promise<Seed> {
  let contact = await client.contact.findUnique({ where: { id: ref }, select: withUser })
  while (contact?.mergedIntoId) contact = await client.contact.findUnique({ where: { id: contact.mergedIntoId }, select: withUser })
  if (contact) return seedOf(contact)

  const application = await client.membershipApplication.findUnique({ where: { id: ref }, select: { applicantEmail: true, convertedUserId: true } })
  const userId = application?.convertedUserId ?? ref
  const user = await client.user.findUnique({ where: { id: userId }, select: userSelect })
  if (user) return (await findContacts({ userId: user.id }, client))[0] ?? { ref: user.id, contact: null, user, email: null }

  const registration = application ? null : await client.eventRegistration.findUnique({ where: { id: ref }, select: { guestEmail: true } })
  const email = (application?.applicantEmail ?? registration?.guestEmail)?.toLowerCase()
  if (!email) throw notFound(PERSON_MISSING)
  const known = (await findByEmails([email], client))[0]
  if (known) return known
  // Khách nay đã có tài khoản bằng chính email này: mở đúng tài khoản, để không tạo thêm một hồ sơ khách.
  const account = await client.user.findFirst({ where: accountWithEmail([email]), select: userSelect })
  return account ? { ref: account.id, contact: null, user: account, email: null } : { ref, contact: null, user: null, email }
}

export async function loadPerson(ref: string, client: Client = db): Promise<Person> {
  return (await assemble([await findSeed(ref, client)], client))[0]!
}

export async function loadPair(refA: string, refB: string, client: Client = db) {
  const [a, b] = await assemble([await findSeed(refA, client), await findSeed(refB, client)], client)
  return [a!, b!] as const
}

// ─── Đọc thông tin của một người ─────────────────────────────────────────────

const lastGuest = ({ registrations }: Person) => registrations.find((row) => row.guestEmail)

export const nameOf = (person: Person) =>
  person.user?.fullName ?? person.contact?.fullName ?? lastGuest(person)?.guestFullName ?? person.applications[0]?.applicantName ?? 'Chưa rõ tên'

export const phoneOf = (person: Person) =>
  person.user ? person.user.phoneNumber : (person.contact?.phoneNumber ?? lastGuest(person)?.guestPhone ?? person.applications[0]?.phoneNumber ?? null)

/** Email đăng nhập chỉ để đăng nhập, nên người có tài khoản thì chỉ lấy email liên hệ họ tự ghi. */
export const emailOf = (person: Person) => (person.user ? person.user.contactEmail : (person.contact?.email ?? person.email))

/** "UMT, KT25A", hoặc tên trường, nơi làm. */
export function placeOf(person: Person) {
  if (person.contact?.affiliation) return person.contact.affiliation
  if (person.user) return person.user.className && `UMT, ${person.user.className}`
  const guest = lastGuest(person)
  if (guest?.guestKind === 'UMT') return ['UMT', guest.guestClass].filter(Boolean).join(', ')
  return guest?.guestSchool ?? null
}

export const studentIdOf = (person: Person) =>
  person.user?.studentId ?? person.applications[0]?.studentId ?? person.registrations.find((row) => row.guestStudentId)?.guestStudentId ?? null

/**
 * Số và email để nhắn. Người đã xin đừng liên hệ thì trả null, nên không nút nhắn nào hiện được. Trong danh sách chỉ cần
 * email khi không có số Zalo.
 */
export function reach(person: Person, { both = false } = {}) {
  if (person.contact?.doNotContactAt) return { phoneNumber: null, email: null }
  const phoneNumber = phoneOf(person)
  return { phoneNumber, email: phoneNumber && !both ? null : emailOf(person) }
}

const PENDING = ['NEW', 'REVIEWING', 'INTERVIEW', 'WAITLISTED', 'ACCEPTED']
export const pendingApplication = ({ applications }: Person) =>
  applications.find((row) => PENDING.includes(row.status) && !row.convertedUserId && ['OPEN', 'CLOSED'].includes(row.recruitmentRound.status))

export type GuestStatus = 'STOPPED' | 'APPLYING' | 'INVITED' | 'APPLIED_BEFORE' | 'NOT_INVITED'

/** Khách đang ở bước nào của việc mời nộp đơn. Lời mời chỉ tính cho đợt đang mở. */
export function guestStatus(person: Person): { status: GuestStatus; appliedYear: number | null } {
  const before = person.applications.find((row) => row.status !== 'WITHDRAWN')
  const appliedYear = before ? (before.recruitmentRound.clubYear ?? schoolYearOf(before.submittedAt)) : null
  const status = person.contact?.doNotContactAt
    ? 'STOPPED'
    : pendingApplication(person)
      ? 'APPLYING'
      : person.contact?.invitedAt && person.contact.invitedRound?.status === 'OPEN'
        ? 'INVITED'
        : before
          ? 'APPLIED_BEFORE'
          : 'NOT_INVITED'
  return { status, appliedYear }
}

/** Đơn cũ đã thành tài khoản, hoặc đã có kết quả ở đợt đang mở: mời nữa cũng không nộp được. */
const cannotApply = ({ user, applications }: Person) => !!user || applications.some((row) => row.convertedUserId || (row.status !== 'WITHDRAWN' && row.recruitmentRound.status === 'OPEN'))

export const canInvite = (person: Person) => person.keepsContact && !cannotApply(person) && ['APPLIED_BEFORE', 'NOT_INVITED'].includes(guestStatus(person).status)

/** Tới từ bao nhiêu buổi thì thành khách quen. */
export const REGULAR_VISITS = 2

/** Người chưa có dòng liên hệ thì tạo từ dữ liệu đang có, ngay trước khi ghi điều gì về họ. */
export async function ensureContact(tx: Prisma.TransactionClient, person: Person): Promise<ContactRow> {
  if (person.contact) return person.contact
  const { user } = person
  return tx.contact.create({
    data: user
      ? { userId: user.id, fullName: user.fullName, groups: user.memberStatus === 'ALUMNI' ? ['ALUMNI'] : [] }
      : {
          fullName: nameOf(person),
          email: person.email,
          phoneNumber: phoneOf(person),
          affiliation: placeOf(person),
          groups: person.visits.length >= REGULAR_VISITS ? ['GUEST'] : [],
        },
    select: contactSelect,
  })
}

/** Khóa dòng liên hệ (tạo nếu chưa có) rồi đọc lại, để hai người bấm cùng lúc thì người sau thấy bản mới. */
export async function lockPerson(tx: Prisma.TransactionClient, ref: string) {
  const before = await loadPerson(ref, tx)
  const { id } = await ensureContact(tx, before)
  await tx.$queryRaw`SELECT id FROM contacts WHERE id = ${id} FOR UPDATE`
  const person = await loadPerson(id, tx)
  return { ...person, contact: person.contact!, created: !before.contact }
}

export const log = (request: FastifyRequest, tx: Prisma.TransactionClient, action: AuditActionName, contactId: string, metadata: Record<string, unknown> = {}, reason?: string) =>
  audit(request, { action, targetType: 'CONTACT', targetId: contactId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata, reason: reason ?? null }, tx)
