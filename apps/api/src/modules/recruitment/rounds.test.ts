import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { ApplicationStatus } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import type { Question } from '../../lib/questions.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'
import { createMemoryStorage } from '../files/storage.js'

// Hộp mở, sửa, đóng đợt và trang sửa câu hỏi.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config, { storage: createMemoryStorage().storage })
const tag = randomUUID().slice(0, 8)
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

let board: string
let manager: string
let deptA: string
let deptB: string
const roundIds: string[] = []
const userIds: string[] = []

async function makeUser(name: string, role: 'BOARD' | 'DEPARTMENT_MANAGER', departmentId?: string) {
  const user = await db.user.create({
    data: {
      username: `${name}-${tag}`,
      email: `${name}-${tag}@test.local`,
      fullName: name,
      passwordHash: 'dummy',
      status: 'ACTIVE',
      mustChangePassword: false,
      roles: { create: { role, departmentId: departmentId ?? null, status: 'ACTIVE', startsAt: new Date(Date.now() - 86_400_000), reason: 'test' } },
    },
  })
  userIds.push(user.id)
  return (await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })).token
}

const call = async (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, token: string | null = board) => {
  const response = await app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(token && { cookies: { [SESSION_COOKIE]: token } }), ...(payload && { payload }) })
  return { status: response.statusCode, body: response.json() }
}

async function createRound(more: object = {}) {
  const { status, body } = await call('POST', '/admin/recruitment', { title: `Đợt thử ${tag}`, opensAt: inDays(-1), closesAt: inDays(10), departmentIds: [deptA, deptB], ...more })
  expect(status).toBe(201)
  roundIds.push(body.id)
  return body as { id: string; slug: string; updatedAt: string; clubYear: number; questions: Question[]; interviewQuestions: unknown[]; status: string }
}
const open = (id: string) => call('POST', `/admin/recruitment/${id}/status`, { status: 'OPEN' })
const close = (id: string) => call('POST', `/admin/recruitment/${id}/status`, { status: 'CLOSED' })
const applyTo = (roundId: string, status: ApplicationStatus = 'NEW') => {
  const code = randomUUID().slice(0, 12)
  return db.membershipApplication.create({ data: { profileCode: code, recruitmentRoundId: roundId, applicantName: 'Ứng viên', applicantEmail: `${code}@test.local`, studentId: code, desiredDepartmentId: deptA, status } })
}
const text = (id: string, label: string, more: Partial<Question> = {}): Question => ({ id, type: 'short_text', label, required: false, options: [], hidden: false, ...more })

beforeAll(async () => {
  await app.ready()
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `a-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `b-${tag}` } })).id
  board = await passTwoFactor(await makeUser('board', 'BOARD'))
  manager = await makeUser('manager', 'DEPARTMENT_MANAGER', deptA)
})

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: roundIds } }, { actorId: { in: userIds } }] } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: { in: roundIds } } })
  await db.recruitmentRound.deleteMany({ where: { id: { in: roundIds } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB] } } })
  await app.close()
})

describe('mở đợt', () => {
  it('tự đặt đường dẫn, năm học và chép câu hỏi của đợt trước, bỏ câu của ban không mở', async () => {
    const own = (id: string, departmentId: string): Question => ({ ...text(id, `Riêng ${id}`), type: 'link', departmentId })
    const pair = async () => {
      const first = await createRound({ questions: [text('chung', 'Câu chung'), text('an', 'Câu ẩn', { hidden: true }), own('a', deptA), own('b', deptB)] })
      const next = await createRound({ departmentIds: [deptA] })
      return { first, next, detail: await call('GET', `/admin/recruitment/${next.id}`) }
    }
    // Tệp test khác chạy song song có thể tạo đợt chen vào giữa, nên làm lại tới khi hai đợt liền nhau.
    let { first, next, detail } = await pair()
    for (let tries = 0; tries < 10 && detail.body.previousRound?.id !== first.id; tries += 1) ({ first, next, detail } = await pair())
    expect(next.questions.map((question) => question.id)).toEqual(['chung', 'a'])
    expect(next.interviewQuestions).toEqual(first.interviewQuestions)
    expect(next.clubYear).toBe(schoolYearOf(inDays(-1)))
    expect(next.slug).not.toBe(first.slug)

    expect(detail.body.previousRound).toEqual({ id: first.id, title: `Đợt thử ${tag}` })
    expect(typeof detail.body.waitingCount).toBe('number')
  })

  it('các mốc phải nối tiếp nhau', async () => {
    const { status, body } = await call('POST', '/admin/recruitment', { title: `Đợt sai mốc ${tag}`, opensAt: inDays(1), closesAt: inDays(10), resultsBy: inDays(5), replyDueAt: inDays(2), departmentIds: [deptA] })
    expect(status).toBe(422)
    expect(body.issues.map((issue: { path: string[] }) => issue.path[0])).toEqual(['resultsBy', 'replyDueAt'])
  })

  it('mở đợt thì câu đang soạn lên web, còn câu trống thì chưa cho mở', async () => {
    const round = await createRound({ questions: [text('1', 'Câu cũ')] })
    const draft = (questions: Question[], updatedAt: string) => call('PATCH', `/admin/recruitment/${round.id}/questions-draft`, { questions, interviewQuestions: [], updatedAt })
    const saved = await draft([text('1', '')], round.updatedAt)
    expect(saved.status).toBe(200)
    const blocked = await open(round.id)
    expect(blocked.status).toBe(422)
    expect(blocked.body.issues[0].path).toEqual(['questions', 0, 'label'])

    await draft([text('1', 'Câu mới')], saved.body.updatedAt)
    const opened = await open(round.id)
    expect(opened.body).toMatchObject({ status: 'OPEN', questionsDraft: null, questions: [{ id: '1', label: 'Câu mới' }] })
    expect((await call('GET', `/public/recruitment-rounds/${round.slug}`, undefined, null)).body.questions[0].label).toBe('Câu mới')
  })

  it('không mở khi còn câu dành cho ban không tuyển đợt này', async () => {
    const round = await createRound({ questions: [text('1', 'Riêng ban B', { departmentId: deptB })] })
    expect((await call('PATCH', `/admin/recruitment/${round.id}`, { departmentIds: [deptA] })).status).toBe(200)
    const { status, body } = await open(round.id)
    expect(status).toBe(422)
    expect(body.issues[0].path).toEqual(['questions', 0, 'departmentId'])
  })
})

describe('sửa đợt', () => {
  it('sửa mốc và chỉ tiêu; bản cũ hơn thì 409, trưởng ban thì 403', async () => {
    const round = await createRound()
    const change = { targetCount: 12, interviewMode: 'ONLINE', firstMeetingAt: inDays(20), updatedAt: round.updatedAt }
    const { status, body } = await call('PATCH', `/admin/recruitment/${round.id}`, change)
    expect(status).toBe(200)
    expect(body).toMatchObject({ targetCount: 12, interviewMode: 'ONLINE' })
    expect((await call('PATCH', `/admin/recruitment/${round.id}`, change)).status).toBe(409)
    expect((await call('PATCH', `/admin/recruitment/${round.id}`, { targetCount: 1 }, manager)).status).toBe(403)
  })

  it('đợt đã đóng: sửa được mốc sau đó, đặt hạn mới thì mở lại và có nhật ký', async () => {
    const round = await createRound({ resultsBy: inDays(12) })
    await open(round.id)
    await close(round.id)
    const patch = (body: object) => call('PATCH', `/admin/recruitment/${round.id}`, body)
    expect((await patch({ targetCount: 9, resultsBy: inDays(15) })).status).toBe(200)
    expect((await patch({ title: 'Tên khác' })).status).toBe(409)
    expect((await patch({ closesAt: inDays(-0.5) })).status).toBe(409)
    expect((await patch({ closesAt: inDays(5), opensAt: inDays(1) })).status).toBe(409)

    expect((await patch({ closesAt: inDays(5) })).body.status).toBe('OPEN')
    const log = await db.auditLog.findFirst({ where: { targetId: round.id, action: AUDIT_ACTIONS.RECRUITMENT_REOPEN_ROUND } })
    expect(log?.metadata).toMatchObject({ fromStatus: 'CLOSED', toStatus: 'OPEN' })
  })

  it('đợt đã lưu trữ thì không mở lại, không sửa câu hỏi', async () => {
    const round = await createRound()
    await open(round.id)
    await close(round.id)
    await call('POST', `/admin/recruitment/${round.id}/status`, { status: 'ARCHIVED' })
    expect((await call('PATCH', `/admin/recruitment/${round.id}`, { closesAt: inDays(5) })).status).toBe(409)
    const { updatedAt } = await db.recruitmentRound.findUniqueOrThrow({ where: { id: round.id } })
    expect((await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt })).status).toBe(409)
  })
})

describe('sửa câu hỏi', () => {
  it('bản đang soạn chỉ thấy ở xem trước, đưa lên rồi khách mới thấy', async () => {
    const round = await createRound({ questions: [text('1', 'Câu cũ')] })
    const { updatedAt } = (await open(round.id)).body
    const saved = await call('PATCH', `/admin/recruitment/${round.id}/questions-draft`, { questions: [text('1', 'Câu mới')], interviewQuestions: [{ id: 'pv', label: 'Câu phỏng vấn kín' }, { id: 'trong', label: ' ' }], updatedAt })
    expect(saved.status).toBe(200)
    const publicLabel = async () => {
      const { body } = await call('GET', `/public/recruitment-rounds/${round.slug}`, undefined, null)
      expect(JSON.stringify(body)).not.toMatch(/interviewQuestions|questionsDraft|Câu phỏng vấn kín/)
      return body.questions[0].label
    }
    expect(await publicLabel()).toBe('Câu cũ')
    const preview = (await call('GET', `/admin/recruitment/${round.id}/preview`)).body
    expect(preview.questions[0].label).toBe('Câu mới')
    expect(preview).not.toHaveProperty('interviewQuestions')

    expect((await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt })).status).toBe(409)
    expect((await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt: saved.body.updatedAt })).status).toBe(200)
    expect(await publicLabel()).toBe('Câu mới')
    expect((await call('GET', `/admin/recruitment/${round.id}`)).body.interviewQuestions).toEqual([{ id: 'pv', label: 'Câu phỏng vấn kín' }])
    expect(await db.auditLog.count({ where: { targetId: round.id, action: AUDIT_ACTIONS.RECRUITMENT_PUBLISH_QUESTIONS } })).toBe(1)
  })

  it('đã có đơn thì chỉ ẩn được câu cũ, không xóa và không đổi kiểu', async () => {
    const round = await createRound({ questions: [text('1', 'Câu cũ')] })
    let { updatedAt } = (await open(round.id)).body
    await applyTo(round.id)
    const publish = async (questions: Question[]) => {
      updatedAt = (await call('PATCH', `/admin/recruitment/${round.id}/questions-draft`, { questions, interviewQuestions: [], updatedAt })).body.updatedAt
      const { status, body } = await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt })
      if (status === 200) updatedAt = body.updatedAt
      return status
    }
    expect(await publish([])).toBe(409)
    expect(await publish([{ ...text('1', 'Câu cũ'), type: 'scale' }])).toBe(409)
    expect(await publish([text('1', 'Câu cũ', { hidden: true }), text('2', 'Câu thêm')])).toBe(200)
  })

  it('câu phỏng vấn đã có phiếu thì xóa thành ẩn', async () => {
    const round = await createRound({ questions: [] })
    const save = async (interviewQuestions: object[]) => {
      const { updatedAt } = await db.recruitmentRound.findUniqueOrThrow({ where: { id: round.id } })
      await call('PATCH', `/admin/recruitment/${round.id}/questions-draft`, { questions: [], interviewQuestions, updatedAt })
      return (await db.recruitmentRound.findUniqueOrThrow({ where: { id: round.id } })).interviewQuestions
    }
    await save([{ id: 'a', label: 'Câu A' }, { id: 'b', label: 'Câu B' }])
    expect(await save([{ id: 'a', label: 'Câu A' }])).toEqual([{ id: 'a', label: 'Câu A' }])
    const application = await applyTo(round.id, 'INTERVIEW')
    await db.interview.create({
      data: { applicationId: application.id, startAt: new Date(), endAt: new Date(), mode: 'ONLINE', createdById: userIds[0]!, assessments: { create: { interviewerId: userIds[0]!, answers: { a: 'Tốt' }, submittedAt: new Date() } } },
    })
    expect(await save([{ id: 'c', label: 'Câu C' }])).toEqual([{ id: 'c', label: 'Câu C' }, { id: 'a', label: 'Câu A', hidden: true }])
  })

  it('trưởng ban không sửa được câu hỏi và không thấy bản đang soạn', async () => {
    const round = await createRound()
    await applyTo(round.id)
    expect((await call('PATCH', `/admin/recruitment/${round.id}/questions-draft`, { questions: [], interviewQuestions: [], updatedAt: round.updatedAt }, manager)).status).toBe(403)
    expect((await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt: round.updatedAt }, manager)).status).toBe(403)
    expect((await call('POST', `/admin/recruitment/${round.id}/questions/publish`, { updatedAt: round.updatedAt }, null)).status).toBe(401)
    const detail = await call('GET', `/admin/recruitment/${round.id}`, undefined, manager)
    expect(detail.status).toBe(200)
    for (const key of ['questionsDraft', 'importedStats', 'waitingCount']) expect(detail.body).not.toHaveProperty(key)
  })
})

describe('danh sách đợt', () => {
  it('trả các mốc mà tab Báo kết quả cần, không kèm câu hỏi phỏng vấn; chưa đăng nhập thì 401', async () => {
    const dates = { resultsBy: inDays(15), replyDueAt: inDays(18), firstMeetingAt: inDays(20) }
    const round = await createRound(dates)
    const { body } = await call('GET', '/admin/recruitment?pageSize=100', undefined, board)
    const item = body.items.find(({ id }: { id: string }) => id === round.id)
    expect(item).toMatchObject({ ...dates, allowUndecided: true })
    expect(item).not.toHaveProperty('interviewQuestions')
    expect((await call('GET', '/admin/recruitment', undefined, null)).status).toBe(401)
  })
  it('lọc theo năm học và trạng thái, trưởng ban vẫn chỉ thấy đợt có đơn vào ban mình', async () => {
    const mine = await createRound()
    const other = await createRound()
    await applyTo(mine.id)
    const ids = async (query: string, token = board) => (await call('GET', `/admin/recruitment?pageSize=100&${query}`, undefined, token)).body.items.map((round: { id: string }) => round.id)
    const year = schoolYearOf(inDays(-1))
    expect(await ids(`year=${year}`)).toEqual(expect.arrayContaining([mine.id, other.id]))
    expect(await ids(`year=${year - 5}`)).not.toContain(mine.id)
    expect(await ids('status=DRAFT', manager)).toContain(mine.id)
    expect(await ids('status=DRAFT', manager)).not.toContain(other.id)
    expect(await ids('status=OPEN', manager)).not.toContain(mine.id)
  })
})
