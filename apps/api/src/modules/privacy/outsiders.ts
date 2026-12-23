import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict } from '../../lib/errors.js'
import { cleanPhone } from '../members/fields.js'
import { anonymizeApplications, anonymizeGuestRegistrations, ERASED_NAME } from './anonymize.js'
import type { OutsiderIds } from './personalData.js'

// Dữ liệu của người không có tài khoản: đơn tuyển, lượt giữ chỗ, liên hệ, tên trong danh sách nhắc, lời mời nộp đơn.

export type Subject = { name: string; email: string | null; phone: string | null; studentId: string | null }
type Row = { name: string | null; emails: (string | null)[]; phone: string | null; studentId?: string | null }

const plain = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()

/** Trùng email là đủ. Chỉ trùng số Zalo hoặc MSSV thì phải trùng cả họ tên, để không đụng dữ liệu của người khác. */
export function belongsTo(subject: Subject, row: Row) {
  if (subject.email && row.emails.some((email) => email && plain(email) === subject.email)) return true
  if (!row.name || plain(row.name) !== plain(subject.name)) return false
  return (!!subject.phone && !!row.phone && cleanPhone(row.phone) === subject.phone) || (!!subject.studentId && !!row.studentId && row.studentId.toUpperCase() === subject.studentId)
}

type Client = Prisma.TransactionClient
const same = (value: string) => ({ equals: value, mode: 'insensitive' as const })
const emailsOf = (subjects: readonly Subject[]) => subjects.flatMap(({ email }) => (email ? [email] : []))

/** Đơn và lượt giữ chỗ có thể là của những người này; lọc lại bằng `belongsTo`. */
async function loadCandidates(subjects: readonly Subject[], client: Client) {
  const [applications, registrations] = await Promise.all([
    client.membershipApplication.findMany({
      where: { OR: [...emailsOf(subjects).map((email) => ({ applicantEmail: same(email) })), ...subjects.map(({ name }) => ({ applicantName: same(name) }))] },
      select: { id: true, applicantName: true, applicantEmail: true, phoneNumber: true, studentId: true, status: true, convertedUserId: true, submittedAt: true },
      orderBy: { submittedAt: 'desc' },
    }),
    client.eventRegistration.findMany({
      where: { userId: null, OR: [...emailsOf(subjects).map((email) => ({ guestEmail: same(email) })), ...subjects.map(({ name }) => ({ guestFullName: same(name) }))] },
      select: { id: true, guestFullName: true, guestEmail: true, guestPhone: true, guestStudentId: true, guestKind: true, guestSchool: true, attendanceStatus: true },
      orderBy: { registeredAt: 'desc' },
    }),
  ])
  return (subject: Subject) => ({
    applications: applications.filter((row) => belongsTo(subject, { name: row.applicantName, emails: [row.applicantEmail], phone: row.phoneNumber, studentId: row.studentId })),
    registrations: registrations.filter((row) => belongsTo(subject, { name: row.guestFullName, emails: [row.guestEmail], phone: row.guestPhone, studentId: row.guestStudentId })),
  })
}

/**
 * Người nhắn Zalo thường chỉ để lại số, còn lượt giữ chỗ có khi chỉ có email. Lấy thêm email trong đơn và lượt đã khớp, mỗi
 * email một dòng để tìm tiếp; email đã khai đứng đầu.
 */
async function withKnownEmails(subject: Subject, client: Client): Promise<Subject[]> {
  const { applications, registrations } = (await loadCandidates([subject], client))(subject)
  const emails = [subject.email, ...applications.map((row) => row.applicantEmail), ...registrations.map((row) => row.guestEmail)].flatMap((email) => (email ? [plain(email)] : []))
  return emails.length > 0 ? [...new Set(emails)].map((email) => ({ ...subject, email })) : [subject]
}

/** Mỗi người là ai với CLB, để danh sách yêu cầu ghi dưới tên; `null` khi chưa thấy dữ liệu nào. */
export async function describeSubjects(subjects: readonly Subject[]) {
  if (subjects.length === 0) return () => null
  const pick = await loadCandidates(subjects, db)
  return (subject: Subject) => {
    const { applications, registrations } = pick(subject)
    if (applications[0]) return { kind: 'APPLICANT' as const, status: applications[0].status }
    if (registrations[0]) return { kind: 'GUEST' as const, school: registrations[0].guestKind === 'UMT' ? 'UMT' : registrations[0].guestSchool }
    return null
  }
}

const findAllContacts = async (people: readonly Subject[], client: Client) => [...new Set((await Promise.all(people.map((person) => findContacts(person, client)))).flat())]

/** Liên hệ của người ngoài, kèm những dòng đã gộp vào nhau. Người có tài khoản đi theo hồ sơ thành viên. */
export async function findContacts(subject: Subject, client: Client = db) {
  const rows = await client.contact.findMany({
    where: { userId: null, OR: [{ fullName: same(subject.name) }, ...(subject.email ? [{ email: same(subject.email) }, { otherEmails: { has: subject.email } }] : [])] },
    select: { id: true, fullName: true, email: true, otherEmails: true, phoneNumber: true, mergedIntoId: true },
  })
  const mine = rows.filter((row) => belongsTo(subject, { name: row.fullName, emails: [row.email, ...row.otherEmails], phone: row.phoneNumber }))
  // Có hồ sơ gộp nhiều lần nên tìm tiếp tới khi không thấy dòng nào mới.
  const links = new Set(mine.flatMap((row) => [row.id, row.mergedIntoId ?? row.id]))
  let family: { id: string; mergedIntoId: string | null }[] = []
  for (let seen = -1; seen < links.size; ) {
    seen = links.size
    const ids = [...links]
    family = await client.contact.findMany({ where: { userId: null, OR: [{ id: { in: ids } }, { mergedIntoId: { in: ids } }] }, select: { id: true, mergedIntoId: true } })
    for (const row of family) links.add(row.id).add(row.mergedIntoId ?? row.id)
  }
  return family.map(({ id }) => id)
}

export async function findReminders({ name, phone }: Subject, client: Client = db) {
  if (!phone) return []
  const rows = await client.recruitmentReminder.findMany({ where: { fullName: same(name) }, select: { id: true, phoneNumber: true } })
  return rows.filter((row) => cleanPhone(row.phoneNumber) === phone).map(({ id }) => id)
}

export async function findOutsiderRecords(subject: Subject, client: Client = db) {
  const people = await withKnownEmails(subject, client)
  const matches = people.map(await loadCandidates(people, client))
  const applications = [...new Set(matches.flatMap((match) => match.applications))]
  const registrations = [...new Set(matches.flatMap((match) => match.registrations))]
  const [contacts, reminders, inviteRows] = await Promise.all([
    findAllContacts(people, client),
    findReminders(subject, client),
    subject.phone ? client.recruitmentInvite.findMany({ where: { fullName: same(subject.name) }, select: { id: true, phoneNumber: true } }) : [],
  ])
  const ids: OutsiderIds = {
    applications: applications.map(({ id }) => id),
    registrations: registrations.map(({ id }) => id),
    contacts,
    reminders,
    invites: inviteRows.filter((row) => cleanPhone(row.phoneNumber) === subject.phone).map(({ id }) => id),
  }
  const emails = emailsOf(people)
  const [deliveries, certificates] = await Promise.all([
    client.notificationDelivery.count({ where: await deliveryWhere(emails, ids, client) }),
    client.certificate.count({ where: { registrationId: { in: ids.registrations }, revokedAt: null } }),
  ])
  return {
    ids,
    emails,
    found: {
      applications: applications.length,
      registrations: registrations.length,
      attendances: registrations.filter((row) => row.attendanceStatus === 'PRESENT').length,
      deliveries,
      certificates,
      contacts: contacts.length > 0 ? 1 : 0,
      reminders: reminders.length + ids.invites.length,
    },
    /** đơn đã thành tài khoản: phải đi theo hồ sơ thành viên */
    isMember: applications.some((row) => row.convertedUserId !== null),
  }
}
export type Found = Awaited<ReturnType<typeof findOutsiderRecords>>['found']

async function deliveryWhere(emails: string[], ids: OutsiderIds, client: Client): Promise<Prisma.NotificationDeliveryWhereInput> {
  const interviews = await client.interview.findMany({ where: { applicationId: { in: ids.applications } }, select: { id: true } })
  return {
    OR: [
      { refType: 'APPLICATION', refId: { in: ids.applications } },
      { refType: 'INTERVIEW', refId: { in: interviews.map(({ id }) => id) } },
      { refType: 'EVENT_REGISTRATION', refId: { in: ids.registrations } },
      { recipient: { in: emails } },
    ],
  }
}

/** "2 lần giữ chỗ, 1 lần điểm danh và 2 thư đã gửi"; trống khi không có gì. */
export function foundText(found: Found) {
  const parts = [
    [found.applications, 'đơn tuyển'],
    [found.registrations, 'lần giữ chỗ'],
    [found.attendances, 'lần điểm danh'],
    [found.deliveries, 'thư đã gửi'],
    [found.certificates, 'giấy xác nhận'],
    [found.contacts, 'thẻ liên hệ'],
    [found.reminders, 'lời nhắc hoặc lời mời nộp đơn'],
  ] as const
  return new Intl.ListFormat('vi').format(parts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`))
}

/** Xóa phần nhận ra được người ở mọi chỗ tìm thấy, trong transaction của yêu cầu. Trả số lượng đã xử lý. */
export async function eraseOutsider(tx: Client, subject: Subject): Promise<Found> {
  const { ids, emails, found, isMember } = await findOutsiderRecords(subject, tx)
  if (isMember) throw conflict('Bạn ấy đã là thành viên nên dữ liệu nằm trong hồ sơ. Bạn nhờ bạn ấy gửi yêu cầu ở trang Quyền riêng tư giúp tụi mình nhé.')
  const now = new Date()

  // Đơn đang xét thì rút khỏi hàng chờ trước, để không ai phỏng vấn hay báo kết quả cho một đơn đã trống.
  const open = await tx.membershipApplication.findMany({ where: { id: { in: ids.applications }, status: { in: ['NEW', 'REVIEWING', 'INTERVIEW', 'WAITLISTED'] } }, select: { id: true, status: true } })
  const openIds = open.map(({ id }) => id)
  await tx.membershipApplication.updateMany({ where: { id: { in: openIds } }, data: { status: 'WITHDRAWN' } })
  await tx.applicationStatusHistory.createMany({ data: open.map(({ id, status }) => ({ applicationId: id, fromStatus: status, toStatus: 'WITHDRAWN' as const })) })
  // Đơn đã nhận mà chưa có tài khoản thì coi như không vào, để không ai tạo tài khoản từ đơn trống.
  await tx.membershipApplication.updateMany({ where: { id: { in: ids.applications }, status: 'ACCEPTED' }, data: { offerReply: 'DECLINE', offerRepliedAt: now } })
  await tx.interview.updateMany({ where: { applicationId: { in: ids.applications }, status: 'SCHEDULED', startAt: { gt: now } }, data: { status: 'CANCELLED' } })

  await tx.notificationDelivery.deleteMany({ where: await deliveryWhere(emails, ids, tx) })
  await anonymizeApplications(tx, ids.applications)
  await anonymizeGuestRegistrations(tx, ids.registrations)
  await tx.contact.updateMany({
    where: { id: { in: ids.contacts } },
    data: {
      groups: [],
      fullName: ERASED_NAME,
      email: null,
      otherEmails: [],
      phoneNumber: null,
      affiliation: null,
      cohort: null,
      major: null,
      graduatedYear: null,
      pastRole: null,
      currentJob: null,
      currentCity: null,
      quote: null,
      helpWith: [],
      note: null,
      mergeBackup: Prisma.DbNull,
    },
  })
  await tx.faceCard.updateMany({ where: { contactId: { in: ids.contacts } }, data: { label: null, link: null, photoFileId: null } })
  await tx.recruitmentInvite.updateMany({ where: { id: { in: ids.invites } }, data: { fullName: ERASED_NAME, phoneNumber: '', expiresAt: now } })
  await tx.recruitmentReminder.deleteMany({ where: { id: { in: ids.reminders } } })
  await tx.consentRecord.updateMany({
    where: { revokedAt: null, OR: [{ subjectType: 'CONTACT', subjectId: { in: ids.contacts } }, { subjectType: 'RECRUITMENT_REMINDER', subjectId: { in: ids.reminders } }] },
    data: { revokedAt: now },
  })
  return found
}

/** Gắn nhãn đừng liên hệ. Chưa có trong danh sách liên hệ thì thêm một dòng để lần sau còn biết mà tránh. */
export async function stopContacting(tx: Client, subject: Subject, account: { id: string } | null) {
  const now = new Date()
  // Danh sách khách ghép theo email, nên chỉ có số Zalo thì phải gắn nhãn kèm email đã tìm ra.
  const people = await withKnownEmails(subject, tx)
  const [email = null, ...otherEmails] = emailsOf(people)
  const listed = await tx.contact.findMany({ where: { OR: [...(account ? [{ userId: account.id }] : []), { email: { in: emailsOf(people) } }] }, select: { id: true } })
  const ids = [...listed.map(({ id }) => id), ...(await findAllContacts(people, tx))]
  if (ids.length > 0) await tx.contact.updateMany({ where: { id: { in: ids } }, data: { doNotContactAt: now } })
  else
    await tx.contact.create({
      data: { fullName: subject.name, doNotContactAt: now, ...(account ? { groups: ['ALUMNI'], userId: account.id } : { groups: ['GUEST'], email, otherEmails, phoneNumber: subject.phone }) },
    })
  await tx.recruitmentReminder.deleteMany({ where: { id: { in: await findReminders(subject, tx) } } })
}
