import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { db } from '../src/db/client.js'
import type { Prisma } from '../src/db/generated/client.js'

// Ràng buộc viết tay trong migration, không nằm trong schema.prisma: migration sau làm rơi mất thì test này báo.
type Tx = Prisma.TransactionClient
const uid = () => randomUUID()
const NOW = new Date()

const user = async (tx: Tx) => {
  const id = uid()
  return (await tx.user.create({ data: { username: id, email: `${id}@test.local`, passwordHash: 'x', fullName: 'Test' } })).id
}
const event = async (tx: Tx) => (await tx.event.create({ data: { title: 'x', slug: uid(), description: '', eventType: 'Workshop', startAt: NOW, endAt: NOW, createdById: await user(tx) } })).id
const application = async (tx: Tx) => {
  const round = await tx.recruitmentRound.create({ data: { title: 'x', slug: uid(), description: '', opensAt: NOW, closesAt: NOW, createdById: await user(tx) } })
  return (await tx.membershipApplication.create({ data: { recruitmentRoundId: round.id, profileCode: uid(), applicantName: 'x', applicantEmail: 'x@test.local', studentId: uid() } })).id
}
const tenure = (userId: string | null) => ({ code: uid(), kind: 'TENURE' as const, userId, recipientName: 'x', content: {} })

/** Bước ghi cuối của mỗi ca phải bị database từ chối đúng vì ràng buộc nêu tên. */
const cases: [string, (tx: Tx) => Promise<unknown>][] = [
  ['club_years_one_running', async (tx) => {
    await tx.clubYear.updateMany({ where: { status: 'RUNNING' }, data: { status: 'CLOSED' } })
    await tx.clubYear.create({ data: { startYear: 1901, status: 'RUNNING' } })
    await tx.clubYear.create({ data: { startYear: 1902, status: 'RUNNING' } })
  }],
  ['interviews_one_scheduled', async (tx) => {
    const data = { applicationId: await application(tx), startAt: NOW, endAt: NOW, mode: 'ONLINE' as const, createdById: await user(tx) }
    await tx.interview.create({ data: { ...data, status: 'NO_SHOW' } })
    await tx.interview.create({ data })
    await tx.interview.create({ data })
  }],
  ['survey_responses_rating_check', async (tx) => tx.surveyResponse.create({ data: { eventId: await event(tx), rating: 6 } })],
  ['member_reviews_term_check', async (tx) => {
    await tx.clubYear.create({ data: { startYear: 1901 } })
    await tx.memberReview.create({ data: { year: 1901, term: 4, userId: await user(tx), level: 'STEADY', reviewerId: await user(tx) } })
  }],
  ['ledger_entries_amount_check', async (tx) => tx.ledgerEntry.create({ data: { kind: 'INCOME', amount: 0, title: 'x', occurredOn: NOW, createdById: await user(tx) } })],
  ['events_budget_check', async (tx) => tx.event.update({ where: { id: await event(tx) }, data: { budget: -1 } })],
  ['face_cards_owner_check', (tx) => tx.faceCard.create({ data: {} })],
  ['department_tasks_owner_check', async (tx) => tx.departmentTask.create({ data: { title: 'x', createdById: await user(tx) } })],
  ['data_requests_subject_check', (tx) => tx.dataRequest.create({ data: { type: 'EXPORT', reason: 'x', scopes: [] } })],
  ['certificates_owner_check', (tx) => tx.certificate.create({ data: { ...tenure(null), kind: 'ATTENDANCE' } })],
  ['certificates_tenure_user_check', async (tx) => {
    const registration = await tx.eventRegistration.create({ data: { eventId: await event(tx), registrationCode: uid() } })
    await tx.certificate.create({ data: { ...tenure(null), registrationId: registration.id } })
  }],
  ['certificates_one_tenure', async (tx) => {
    const userId = await user(tx)
    await tx.certificate.create({ data: tenure(userId) })
    await tx.certificate.create({ data: tenure(userId) })
  }],
]

afterAll(() => db.$disconnect())

describe('ràng buộc database viết tay', () => {
  it.each(cases)('%s', async (name, write) => {
    const error = await db.$transaction(write).then(() => null, (caught: Error) => caught)
    expect(error).not.toBeNull()
    // Lỗi trùng chỉ nêu tên cột, lỗi CHECK nêu tên ràng buộc.
    if (name.endsWith('_check')) expect(error!.message).toContain(name)
    else expect(error).toMatchObject({ code: 'P2002' })
  })
})
