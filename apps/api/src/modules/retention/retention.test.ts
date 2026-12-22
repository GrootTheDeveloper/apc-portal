import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { findExpired, runDailyRetentionDryRun, runRetentionDryRun } from './service.js'

// Mỗi test chạy trong một transaction REPEATABLE READ rồi rollback: không thấy dữ liệu test file khác ghi song song,
// không để lại bản ghi nào.
const ROLLBACK = new Error('rollback')
async function inSandbox(fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  await db
    .$transaction(
      async (tx) => {
        await fn(tx)
        throw ROLLBACK
      },
      { isolationLevel: 'RepeatableRead', timeout: 30_000 },
    )
    .catch((error: unknown) => {
      if (error !== ROLLBACK) throw error
    })
}

const NOW = new Date('2028-03-15T05:00:00Z')
// Hạn 12 tháng rơi vào 14/03/2028 (quá 1 ngày) và 16/03/2028 (còn 1 ngày).
const YEAR = { expired: new Date('2027-03-14T05:00:00Z'), notYet: new Date('2027-03-16T05:00:00Z') }
// Hạn 90 ngày rơi vào 14/03/2028 và 16/03/2028.
const EMAIL = { expired: new Date('2027-12-15T05:00:00Z'), notYet: new Date('2027-12-17T05:00:00Z') }

const INVITE = { expired: new Date('2028-03-14T05:00:00Z'), notYet: new Date('2028-03-16T05:00:00Z') }

const uid = () => randomUUID()

function createUser(tx: Prisma.TransactionClient, data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  const id = uid()
  return tx.user.create({ data: { username: id, email: `${id}@test.local`, passwordHash: 'x', fullName: 'Test', ...data } })
}

async function createApplication(tx: Prisma.TransactionClient, closesAt: Date, status: 'NEW' | 'WAITLISTED' | 'REJECTED' | 'WITHDRAWN' | 'ACCEPTED') {
  const { id: createdById } = await createUser(tx)
  await tx.recruitmentRound.create({
    data: {
      title: 'Test', slug: uid(), description: '', status: 'CLOSED', opensAt: new Date('2027-01-01T00:00:00Z'), closesAt, createdById,
      applications: { create: { profileCode: uid(), applicantName: 'Test', applicantEmail: 'a@test.local', studentId: uid(), status } },
    },
  })
}

async function createRegistration(tx: Prisma.TransactionClient, endAt: Date, guest: boolean) {
  const { id } = await createUser(tx)
  await tx.event.create({
    data: {
      title: 'Test', slug: uid(), description: '', eventType: 'Workshop', status: 'ENDED', startAt: endAt, endAt, createdById: id,
      registrations: { create: { registrationCode: uid(), ...(guest ? { guestEmail: 'a@test.local' } : { userId: id }) } },
    },
  })
}

const createDelivery = (tx: Prisma.TransactionClient, createdAt: Date) =>
  tx.notificationDelivery.create({ data: { type: 'TEST', recipient: 'a@test.local', refType: 'TEST', refId: uid(), status: 'SENT', createdAt } })

async function createInvite(tx: Prisma.TransactionClient, expiresAt: Date) {
  const { id: createdById } = await createUser(tx)
  await tx.recruitmentRound.create({
    data: {
      title: 'Test', slug: uid(), description: '', opensAt: expiresAt, closesAt: expiresAt, createdById,
      invites: { create: { fullName: 'Test', phoneNumber: '0900', tokenHash: uid(), expiresAt, createdById } },
    },
  })
}

type Group = keyof Awaited<ReturnType<typeof findExpired>>
type Create = (tx: Prisma.TransactionClient, at: Date) => Promise<unknown>

const cases: { name: string; group: Group; dates: typeof YEAR; create: Create }[] = [
  { name: 'hồ sơ không trúng tuyển', group: 'unsuccessfulApplications', dates: YEAR, create: (tx, at) => createApplication(tx, at, 'REJECTED') },
  { name: 'hồ sơ dự bị không được gọi', group: 'unsuccessfulApplications', dates: YEAR, create: (tx, at) => createApplication(tx, at, 'WAITLISTED') },
  { name: 'lời mời nộp đơn chưa dùng', group: 'unusedInvites', dates: INVITE, create: createInvite },
  { name: 'hồ sơ đã rút', group: 'unsuccessfulApplications', dates: YEAR, create: (tx, at) => createApplication(tx, at, 'WITHDRAWN') },
  { name: 'hồ sơ được chấp nhận', group: 'acceptedApplications', dates: YEAR, create: (tx, at) => createApplication(tx, at, 'ACCEPTED') },
  { name: 'đăng ký sự kiện của khách', group: 'guestRegistrations', dates: YEAR, create: (tx, at) => createRegistration(tx, at, true) },
  { name: 'tài khoản ngừng hoạt động', group: 'inactiveAccounts', dates: YEAR, create: (tx, at) => createUser(tx, { status: 'INACTIVE', deactivatedAt: at }) },
  { name: 'bản ghi gửi email', group: 'emailDeliveries', dates: EMAIL, create: createDelivery },
]

/** Số dòng và mã băm nội dung của mọi bảng, trừ nhật ký (bảng duy nhất được ghi thêm). */
async function snapshot(tx: Prisma.TransactionClient) {
  const tables = await tx.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> 'audit_logs' ORDER BY 1`
  const result: Record<string, unknown> = {}
  for (const { name } of tables) {
    const [row] = await tx.$queryRawUnsafe<unknown[]>(
      `SELECT count(*)::int AS rows, md5(string_agg(t::text, '|' ORDER BY t::text)) AS hash FROM "${name}" t`,
    )
    result[name] = row
  }
  return result
}

afterAll(() => db.$disconnect())

describe('findExpired (B7)', () => {
  it.each(cases)('$name: đếm bản ghi quá hạn 1 ngày, không đếm bản ghi còn 1 ngày', async ({ group, dates, create }) => {
    await inSandbox(async (tx) => {
      const before = await findExpired(NOW, tx)
      await create(tx, dates.notYet)
      expect(await findExpired(NOW, tx)).toEqual(before)
      await create(tx, dates.expired)
      expect(await findExpired(NOW, tx)).toEqual({ ...before, [group]: before[group] + 1 })
    })
  })

  it('không đếm hồ sơ chưa có kết quả, đăng ký của thành viên, tài khoản đang hoạt động', async () => {
    await inSandbox(async (tx) => {
      const before = await findExpired(NOW, tx)
      await createApplication(tx, YEAR.expired, 'NEW')
      await createRegistration(tx, YEAR.expired, false)
      await createUser(tx, { status: 'ACTIVE', deactivatedAt: YEAR.expired })
      expect(await findExpired(NOW, tx)).toEqual(before)
    })
  })

  it('chạy ngày 29/02 không đếm sớm bản ghi hết hạn ngày 01/03', async () => {
    await inSandbox(async (tx) => {
      const leapDay = new Date('2028-02-29T05:00:00Z')
      const before = await findExpired(leapDay, tx)
      await createUser(tx, { status: 'INACTIVE', deactivatedAt: new Date('2027-03-01T04:00:00Z') })
      expect(await findExpired(leapDay, tx)).toEqual(before)
    })
  })
})

describe('runRetentionDryRun (B7)', () => {
  it('không đổi dữ liệu bảng nào, ghi một dòng nhật ký SERVICE chỉ có số lượng', async () => {
    await inSandbox(async (tx) => {
      for (const { dates, create } of cases) await create(tx, dates.expired)
      const where = { action: 'retention.dry_run' }
      const known = (await tx.auditLog.findMany({ where, select: { id: true } })).map((log) => log.id)
      const before = await snapshot(tx)
      expect(before).toHaveProperty('membership_applications')

      const counts = await runRetentionDryRun(NOW, tx)

      expect(await snapshot(tx)).toEqual(before)
      const logs = await tx.auditLog.findMany({ where: { ...where, id: { notIn: known } } })
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({
        actorType: 'SERVICE', actorId: null, serviceName: 'retention', category: 'OPERATIONS', result: 'SUCCESS', metadata: counts,
      })
      expect(Object.values(counts).every((count) => count > 0)).toBe(true)
    })
  })

  it('tác vụ định kỳ chỉ chạy một lần mỗi ngày theo giờ Việt Nam', async () => {
    await inSandbox(async (tx) => {
      await tx.auditLog.deleteMany({ where: { action: 'retention.dry_run' } })
      const now = new Date()
      expect(await runDailyRetentionDryRun(now, tx)).not.toBeNull()
      expect(await runDailyRetentionDryRun(now, tx)).toBeNull()
      expect(await runDailyRetentionDryRun(new Date(now.getTime() + 24 * 3600 * 1000), tx)).not.toBeNull()
    })
  })
})
