import { db } from '../../db/client.js'

export type Recipient = { recipientName: string | null; context: string | null; phoneNumber: string | null }

type Row = { id: string; recipient: string; refType: string; refId: string }

/** Bỏ truy vấn khi không có mã nào để tra. */
const lookUp = <T>(ids: string[], find: (ids: string[]) => Promise<T[]>) => (ids.length > 0 ? find(ids) : Promise.resolve([]))

/**
 * Tên, số và buổi liên quan của từng lượt gửi, tra theo bản ghi gốc. Số truy vấn không tăng theo số dòng.
 * Số của thành viên chỉ có khi `allPhones` (người xem là Ban Chủ nhiệm) hoặc chính chủ đã bật chia sẻ số Zalo.
 */
export async function describeRecipients(rows: Row[], allPhones: boolean) {
  const ids = (refType: string) => rows.filter((row) => row.refType === refType).map((row) => row.refId)
  const person = { fullName: true, phoneNumber: true, showZalo: true } as const
  const memberPhone = (user?: { phoneNumber: string | null; showZalo: boolean } | null) => (user && (allPhones || user.showZalo) ? user.phoneNumber : null)
  const applicant = { id: true, applicantName: true, phoneNumber: true } as const
  const [applications, interviews, registrations, events, mailings, guests, users] = await Promise.all([
    lookUp(ids('APPLICATION'), (found) => db.membershipApplication.findMany({ where: { id: { in: found } }, select: applicant })),
    lookUp(ids('INTERVIEW'), (found) => db.interview.findMany({ where: { id: { in: found } }, select: { id: true, application: { select: applicant } } })),
    lookUp(ids('EVENT_REGISTRATION'), (found) =>
      db.eventRegistration.findMany({
        where: { id: { in: found } },
        select: { id: true, guestFullName: true, guestPhone: true, user: { select: person }, event: { select: { title: true } } },
      }),
    ),
    lookUp(ids('EVENT'), (found) => db.event.findMany({ where: { id: { in: found } }, select: { id: true, title: true } })),
    lookUp(ids('MAILING'), (found) => db.mailing.findMany({ where: { id: { in: found } }, select: { id: true, subject: true } })),
    lookUp(ids('EVENT'), (found) =>
      db.eventRegistration.findMany({
        where: { eventId: { in: found }, guestEmail: { in: rows.map((row) => row.recipient) } },
        select: { eventId: true, guestEmail: true, guestFullName: true, guestPhone: true },
      }),
    ),
    // Đơn, lịch hẹn và lượt giữ chỗ đã có tên người nhận.
    lookUp(
      rows.filter((row) => !['APPLICATION', 'INTERVIEW', 'EVENT_REGISTRATION'].includes(row.refType)).map((row) => row.recipient),
      (found) => db.user.findMany({ where: { email: { in: found } }, select: { email: true, ...person } }),
    ),
  ])

  return new Map<string, Recipient>(
    rows.map((row) => {
      const application =
        row.refType === 'INTERVIEW'
          ? interviews.find((item) => item.id === row.refId)?.application
          : applications.find((item) => item.id === row.refId)
      const registration = registrations.find((item) => item.id === row.refId)
      const guest = guests.find((item) => item.eventId === row.refId && item.guestEmail === row.recipient)
      const user = users.find((item) => item.email === row.recipient)
      const context = registration?.event.title ?? events.find((item) => item.id === row.refId)?.title ?? mailings.find((item) => item.id === row.refId)?.subject ?? null
      const name = application?.applicantName ?? registration?.guestFullName ?? registration?.user?.fullName ?? guest?.guestFullName ?? user?.fullName
      // Khách gõ email trùng email một thành viên thì vẫn là khách: chỉ dùng số khách tự để lại.
      const visitor = registration?.user === null ? registration : guest
      const phone = application ? application.phoneNumber : visitor ? visitor.guestPhone : memberPhone(registration?.user ?? user)
      return [row.id, { recipientName: name ?? null, context, phoneNumber: phone ?? null }]
    }),
  )
}
