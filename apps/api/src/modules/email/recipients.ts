import { db } from '../../db/client.js'

export type Recipient = { recipientName: string | null; context: string | null; phoneNumber: string | null }

type Row = { id: string; recipient: string; refType: string; refId: string }

/** Tên, số và buổi liên quan của từng lượt gửi, tra theo bản ghi gốc. Số truy vấn không tăng theo số dòng. */
export async function describeRecipients(rows: Row[]) {
  const ids = (refType: string) => rows.filter((row) => row.refType === refType).map((row) => row.refId)
  const person = { fullName: true, phoneNumber: true } as const
  const applicant = { id: true, applicantName: true, phoneNumber: true } as const
  const [applications, interviews, registrations, events, guests, users] = await Promise.all([
    db.membershipApplication.findMany({ where: { id: { in: ids('APPLICATION') } }, select: applicant }),
    db.interview.findMany({ where: { id: { in: ids('INTERVIEW') } }, select: { id: true, application: { select: applicant } } }),
    db.eventRegistration.findMany({
      where: { id: { in: ids('EVENT_REGISTRATION') } },
      select: { id: true, guestFullName: true, guestPhone: true, user: { select: person }, event: { select: { title: true } } },
    }),
    db.event.findMany({ where: { id: { in: ids('EVENT') } }, select: { id: true, title: true } }),
    db.eventRegistration.findMany({
      where: { eventId: { in: ids('EVENT') }, guestEmail: { in: rows.map((row) => row.recipient) } },
      select: { eventId: true, guestEmail: true, guestFullName: true, guestPhone: true },
    }),
    db.user.findMany({ where: { email: { in: rows.map((row) => row.recipient) } }, select: { email: true, ...person } }),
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
      const context = registration?.event.title ?? events.find((item) => item.id === row.refId)?.title ?? null
      const name = application?.applicantName ?? registration?.guestFullName ?? registration?.user?.fullName ?? guest?.guestFullName ?? user?.fullName
      const phone = application ? application.phoneNumber : (registration?.guestPhone ?? registration?.user?.phoneNumber ?? guest?.guestPhone ?? user?.phoneNumber)
      return [row.id, { recipientName: name ?? null, context, phoneNumber: phone ?? null }]
    }),
  )
}
