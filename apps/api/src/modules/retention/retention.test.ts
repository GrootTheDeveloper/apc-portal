import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { findExpired, listExpiring, runDailyRetention, runDailyRetentionDryRun, runRetention, runRetentionDryRun } from './service.js'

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

// Mốc ở xa trong quá khứ: chỉ dữ liệu tạo ở đây mới quá hạn, `runRetention` không khóa dòng của test file khác.
const NOW = new Date('2008-03-15T05:00:00Z')
// Hạn 12 tháng rơi vào 14/03/2008 (quá 1 ngày) và 16/03/2008 (còn 1 ngày).
const YEAR = { expired: new Date('2007-03-14T05:00:00Z'), notYet: new Date('2007-03-16T05:00:00Z') }
// Hạn 90 ngày rơi vào 14/03/2008 và 16/03/2008.
const EMAIL = { expired: new Date('2007-12-15T05:00:00Z'), notYet: new Date('2007-12-17T05:00:00Z') }

const INVITE = { expired: new Date('2008-03-14T05:00:00Z'), notYet: new Date('2008-03-16T05:00:00Z') }

const uid = () => randomUUID()

function createUser(tx: Prisma.TransactionClient, data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  const id = uid()
  return tx.user.create({ data: { username: id, email: `${id}@test.local`, passwordHash: 'x', fullName: 'Test', ...data } })
}

async function createApplication(tx: Prisma.TransactionClient, closesAt: Date, status: 'NEW' | 'WAITLISTED' | 'REJECTED' | 'WITHDRAWN' | 'ACCEPTED') {
  const { id: createdById } = await createUser(tx)
  await tx.recruitmentRound.create({
    data: {
      title: 'Test', slug: uid(), description: '', status: 'CLOSED', opensAt: new Date('2007-01-01T00:00:00Z'), closesAt, createdById,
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
  { name: 'tài khoản ngừng hoạt động', group: 'inactiveAccounts', dates: YEAR, create: (tx, at) => createUser(tx, { status: 'INACTIVE', deactivatedAt: at, phoneNumber: '0900' }) },
  { name: 'bản ghi gửi email', group: 'emailDeliveries', dates: EMAIL, create: createDelivery },
]

/** Số dòng và mã băm nội dung của mọi bảng, trừ nhật ký (bảng duy nhất được ghi thêm). */
async function snapshot(tx: Prisma.TransactionClient) {
  const tables = await tx.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> 'audit_logs' ORDER BY 1`
  // Gộp một truy vấn: hỏi từng bảng thì dễ quá giờ khi máy bận.
  const rows = await tx.$queryRawUnsafe<{ name: string; rows: number; hash: string | null }[]>(
    tables.map(({ name }) => `SELECT '${name}' AS name, count(*)::int AS rows, md5(string_agg(t::text, '|' ORDER BY t::text)) AS hash FROM "${name}" t`).join(' UNION ALL '),
  )
  return Object.fromEntries(rows.map(({ name, ...row }) => [name, row]))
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
      const leapDay = new Date('2008-02-29T05:00:00Z')
      const before = await findExpired(leapDay, tx)
      await createUser(tx, { status: 'INACTIVE', deactivatedAt: new Date('2007-03-01T04:00:00Z') })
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

describe('runRetention', () => {
  const statuses = ['REJECTED', 'WAITLISTED', 'WITHDRAWN', 'ACCEPTED'] as const

  it('đơn quá 12 tháng mất phần nhận ra người, đơn chưa tới hạn giữ nguyên; chạy lại không đổi gì', async () => {
    await inSandbox(async (tx) => {
      for (const status of statuses) await createApplication(tx, YEAR.expired, status)
      await createApplication(tx, YEAR.expired, 'NEW')
      await createApplication(tx, YEAR.notYet, 'REJECTED')
      await tx.membershipApplication.updateMany({
        where: { applicantEmail: 'a@test.local' },
        data: { phoneNumber: '0900', experience: 'Kể riêng', internalNote: 'Ghi riêng', answers: { a: 'Trả lời riêng' } },
      })
      const expired = { recruitmentRound: { closesAt: YEAR.expired } }
      const { id: memberId } = await createUser(tx)
      const accepted = await tx.membershipApplication.findFirstOrThrow({ where: { ...expired, status: 'ACCEPTED' } })
      await tx.membershipApplication.update({ where: { id: accepted.id }, data: { convertedUserId: memberId } })

      const first = await runRetention(NOW, tx)
      expect(first.applications).toBeGreaterThanOrEqual(statuses.length)
      const rows = await tx.membershipApplication.findMany({ where: { ...expired, status: { in: [...statuses] } } })
      expect(rows).toHaveLength(statuses.length)
      for (const row of rows) {
        expect(row).toMatchObject({ phoneNumber: null, experience: null, internalNote: null, answers: null })
        expect(row.applicantEmail).toMatch(/@an-danh\.invalid$/)
        // Bạn đã thành thành viên thì họ tên và MSSV còn trong hồ sơ, đơn cũng giữ.
        if (row.id === accepted.id) expect(row).toMatchObject({ applicantName: 'Test', studentId: accepted.studentId })
        else expect(row.applicantName).toBe('Đã ẩn danh')
      }
      for (const where of [{ ...expired, status: 'NEW' as const }, { recruitmentRound: { closesAt: YEAR.notYet } }]) {
        expect(await tx.membershipApplication.findFirstOrThrow({ where })).toMatchObject({ applicantName: 'Test', phoneNumber: '0900', experience: 'Kể riêng' })
      }

      const before = await snapshot(tx)
      expect(await runRetention(NOW, tx)).toEqual({ applications: 0, invites: 0, reminders: 0 })
      expect(await snapshot(tx)).toEqual(before)
      expect(await findExpired(NOW, tx)).toMatchObject({ unsuccessfulApplications: 0, acceptedApplications: 0 })
    })
  })

  it('xóa phiếu, lời xin đổi giờ, thư và đồng ý đi theo đơn; nhật ký chỉ có số lượng', async () => {
    await inSandbox(async (tx) => {
      await createApplication(tx, YEAR.expired, 'REJECTED')
      const { id } = await tx.membershipApplication.findFirstOrThrow({ where: { recruitmentRound: { closesAt: YEAR.expired } } })
      await tx.applicationStatusHistory.create({ data: { applicationId: id, fromStatus: 'REVIEWING', toStatus: 'REJECTED', reason: 'Lý do riêng' } })
      await tx.notificationDelivery.create({ data: { type: 'TEST', recipient: 'a@test.local', refType: 'APPLICATION', refId: id, status: 'SENT' } })
      await tx.consentRecord.create({ data: { subjectType: 'APPLICATION', subjectId: id, purpose: 'RECRUITMENT_PROCESSING', policyVersion: 'x' } })
      const known = (await tx.auditLog.findMany({ where: { action: 'retention.run' }, select: { id: true } })).map((log) => log.id)

      const counts = await runRetention(NOW, tx)

      expect(await tx.applicationStatusHistory.findFirstOrThrow({ where: { applicationId: id } })).toMatchObject({ reason: null })
      expect(await tx.notificationDelivery.count({ where: { refId: id } })).toBe(0)
      expect(await tx.consentRecord.count({ where: { subjectId: id, revokedAt: null } })).toBe(0)
      const logs = await tx.auditLog.findMany({ where: { action: 'retention.run', id: { notIn: known } } })
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({ actorType: 'SERVICE', serviceName: 'retention', metadata: counts })
      expect(Object.values(logs[0]!.metadata as object).every((value) => typeof value === 'number')).toBe(true)
    })
  })

  it('lời mời hết hạn mất tên và số; tên trong danh sách nhắc bị xóa từ ngày hôm sau khi đã nhắn', async () => {
    await inSandbox(async (tx) => {
      await createInvite(tx, INVITE.expired)
      await createInvite(tx, INVITE.notYet)
      const remind = (contactedAt: Date | null) => tx.recruitmentReminder.create({ data: { fullName: 'Test', phoneNumber: uid(), code: uid(), contactedAt } })
      // NOW là 12 giờ trưa giờ Việt Nam.
      const yesterday = await remind(new Date(NOW.getTime() - 13 * 3600 * 1000))
      const today = await remind(new Date(NOW.getTime() - 3600 * 1000))
      const waiting = await remind(null)

      await runRetention(NOW, tx)

      const invite = (expiresAt: Date) => tx.recruitmentInvite.findFirstOrThrow({ where: { expiresAt } })
      expect(await invite(INVITE.expired)).toMatchObject({ fullName: 'Đã ẩn danh', phoneNumber: '' })
      expect(await invite(INVITE.notYet)).toMatchObject({ fullName: 'Test', phoneNumber: '0900' })
      const left = await tx.recruitmentReminder.findMany({ where: { id: { in: [yesterday.id, today.id, waiting.id] } }, select: { id: true } })
      expect(left.map(({ id }) => id).sort()).toEqual([today.id, waiting.id].sort())
    })
  })

  it('mỗi ngày theo giờ Việt Nam chỉ chạy một lần', async () => {
    await inSandbox(async (tx) => {
      await tx.auditLog.deleteMany({ where: { action: 'retention.run' } })
      // Tác vụ khác ghi cùng loại nhật ký thì không tính.
      await tx.auditLog.create({ data: { actorType: 'SERVICE', serviceName: 'member-status', action: 'retention.run', targetType: 'RETENTION', category: 'OPERATIONS', result: 'SUCCESS', createdAt: NOW } })
      expect(await runDailyRetention(NOW, tx)).not.toBeNull()
      await tx.auditLog.updateMany({ where: { action: 'retention.run' }, data: { createdAt: NOW } })
      expect(await runDailyRetention(NOW, tx)).toBeNull()
      expect(await runDailyRetention(new Date(NOW.getTime() + 24 * 3600 * 1000), tx)).not.toBeNull()
    })
  })
})

describe('listExpiring', () => {
  it('nêu nhóm hết hạn trong 30 ngày tới; người đã cho giữ liên hệ và nhóm còn xa thì không', async () => {
    await inSandbox(async (tx) => {
      const known = new Set((await listExpiring(NOW, tx)).map(({ id }) => id))
      const far = new Date(NOW.getTime() - 300 * 24 * 3600 * 1000)
      await createApplication(tx, YEAR.notYet, 'REJECTED')
      await createApplication(tx, far, 'REJECTED')
      await createRegistration(tx, YEAR.notYet, true)
      const former = { status: 'INACTIVE', phoneNumber: '0900', deactivatedAt: YEAR.notYet } as const
      await createUser(tx, former)
      const kept = await createUser(tx, former)
      // Cựu thành viên còn tài khoản thì tính từ ngày ra trường.
      const alumnus = await createUser(tx, { status: 'ACTIVE', memberStatus: 'ALUMNI', phoneNumber: '0900' })
      await tx.memberStatusChange.create({ data: { userId: alumnus.id, action: 'GRADUATE', effectiveAt: YEAR.notYet, appliedAt: YEAR.notYet, createdById: alumnus.id } })
      await tx.consentRecord.create({ data: { subjectType: 'USER', subjectId: kept.id, purpose: 'CONTACT_KEEP', policyVersion: 'x' } })

      const rows = (await listExpiring(NOW, tx)).filter(({ id }) => !known.has(id))
      expect(rows.map(({ kind, count }) => [kind, count]).sort()).toEqual([['APPLICATIONS', 1], ['FORMER_MEMBER', 1], ['FORMER_MEMBER', 1], ['GUESTS', 1]])
      expect(rows.every(({ expiresAt }) => expiresAt.getTime() === new Date('2008-03-16T05:00:00Z').getTime())).toBe(true)
    })
  })
})
