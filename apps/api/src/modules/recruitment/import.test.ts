import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import type { Question } from '../../lib/questions.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'
import { answerFor, guessColumns, guessDateOrder, isConsent, questionFor, readCohort, readDate } from './importRows.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000

let board: string
let manager: string
let dept: string
let roundId: string
const roundIds: string[] = []
const userIds: string[] = []

const HEAD = ['ID', 'Start time', 'Completion time', 'Email', 'Name', 'Họ và tên của bạn', 'Email trường', 'MSSV', 'Ngành học', 'Bạn học năm mấy?', 'SĐT (Zalo)', 'Bạn muốn vào ban nào?', 'Mình đồng ý cho CLB xử lý dữ liệu', 'Bạn biết APC từ đâu?']
const COLUMNS = ['skip', 'skip', 'submittedAt', 'skip', 'skip', 'applicantName', 'applicantEmail', 'studentId', 'major', 'cohort', 'phoneNumber', 'department', 'consent', 'extra']

/** "19/12/2026 14:05" của một thời điểm, theo giờ Việt Nam. */
const vn = (date: Date) => {
  const [day, time] = new Date(date.getTime() + 7 * 3_600_000).toISOString().split('T')
  return `${day!.split('-').reverse().join('/')} ${time!.slice(0, 5)}`
}
const ago = (days: number) => new Date(Math.floor((Date.now() - days * DAY) / 60_000) * 60_000)

type Line = { name?: string; key?: string; at?: Date; email?: string; phone?: string; department?: string; consent?: string; from?: string }
const line = ({ name = 'Trần Đức Huy', key = randomUUID().slice(0, 6), at = ago(3), email, phone = '0900000112', department = `Ban Nhập ${tag}`, consent = 'Mình đồng ý', from = 'Bạn bè rủ' }: Line = {}) =>
  ['1', vn(at), vn(at), 'anonymous', '', name, email ?? `${key}-${tag}@st.umt.edu.vn`, `N${key}${tag}`.slice(0, 18), 'Khoa học dữ liệu', 'Năm 1', phone, department, consent, from].join(';')
const csv = (...lines: string[]) => [HEAD.join(';'), ...lines].join('\r\n')

const call = (method: 'GET' | 'POST', path: string, payload?: object, token: string | null = board, id = roundId) =>
  app.inject({ method, url: `/admin/recruitment/${id}/import${path}`, headers: { origin: config.WEB_URL }, ...(token && { cookies: { [SESSION_COOKIE]: token } }), ...(payload && { payload }) })
const preview = (text: string, more: object = {}, id = roundId) => call('POST', '/validate', { text, columns: COLUMNS, dateOrder: 'DMY', ...more }, board, id)
const commit = (text: string, expected: number, id = roundId, token: string | null = board) => call('POST', '/commit', { text, columns: COLUMNS, dateOrder: 'DMY', expected }, token, id)

async function makeUser(name: string, role: 'BOARD' | 'DEPARTMENT_MANAGER', departmentId?: string) {
  const user = await db.user.create({
    data: {
      username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, fullName: `Người ${name}`, passwordHash: 'dummy', status: 'ACTIVE', mustChangePassword: false,
      roles: { create: { role, departmentId: departmentId ?? null, status: 'ACTIVE', startsAt: new Date(Date.now() - DAY), reason: 'test' } },
    },
  })
  userIds.push(user.id)
  return (await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })).token
}

async function makeRound(status: 'OPEN' | 'ARCHIVED' = 'OPEN') {
  const { id } = await db.recruitmentRound.create({
    data: {
      title: `Đợt nhập ${tag}`, slug: `nhap-${randomUUID().slice(0, 8)}`, description: 'Đợt để thử', status, opensAt: ago(10), closesAt: new Date(Date.now() + DAY), createdById: userIds[0]!,
      departments: { connect: { id: dept } }, questions: [{ id: 'vi-sao', type: 'long_text', label: 'Vì sao?', required: true, options: [] }], questionsDraft: [{ id: 'vi-sao', type: 'long_text', label: 'Vì sao thế?', required: true, options: [] }],
    },
  })
  roundIds.push(id)
  return id
}

beforeAll(async () => {
  await app.ready()
  dept = (await db.department.create({ data: { name: `Ban Nhập ${tag}`, code: `nhap-${tag}` } })).id
  board = await passTwoFactor(await makeUser('nhap-board', 'BOARD'))
  manager = await makeUser('nhap-manager', 'DEPARTMENT_MANAGER', dept)
  roundId = await makeRound()
})

afterAll(async () => {
  const rounds = { recruitmentRoundId: { in: roundIds } }
  const ids = (await db.membershipApplication.findMany({ where: rounds, select: { id: true } })).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
  await db.membershipApplication.deleteMany({ where: rounds })
  await db.recruitmentRound.deleteMany({ where: { id: { in: roundIds } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: dept } })
  await app.close()
})

describe('Đọc hiểu tệp', () => {
  it('đoán cột: cột biểu mẫu tự thêm thì bỏ, câu lạ thành câu hỏi thêm', () => {
    expect(guessColumns(HEAD, [HEAD.map(() => 'x')])).toEqual(COLUMNS)
    expect(guessColumns(['Vì sao bạn muốn vào CLB?', 'Khóa', 'Khoa', 'Cột trống'], [['a', 'b', 'c', '']])).toEqual(['extra', 'cohort', 'extra', 'skip'])
  })

  it('đọc ngày theo giờ Việt Nam, nhận ra kiểu tháng đứng trước', () => {
    expect(readDate('19/12/2026 14:05', 'DMY')?.toISOString()).toBe('2026-12-19T07:05:00.000Z')
    expect(readDate('12/19/26 2:05:30 PM', 'MDY')?.toISOString()).toBe('2026-12-19T07:05:30.000Z')
    expect(readDate('2026-12-19 00:30', 'DMY')?.toISOString()).toBe('2026-12-18T17:30:00.000Z')
    expect([readDate('31/02/2026', 'DMY'), readDate('hôm qua', 'DMY'), readDate('', 'DMY')]).toEqual([null, null, null])
    const now = new Date('2026-12-22T00:00:00Z')
    expect(guessDateOrder(['12/19/2026', '12/03/2026'], now)).toEqual({ order: 'MDY', sure: true })
    expect(guessDateOrder(['19/12/2026'], now)).toEqual({ order: 'DMY', sure: true })
    expect(guessDateOrder(['03/12/2026'], now)).toEqual({ order: 'DMY', sure: false })
    expect(guessDateOrder(['12/03/2027', '01/02/2026'], now).sure).toBe(false)
  })

  it('đọc khóa: năm thứ mấy thì tính theo năm học lúc nộp', () => {
    const at = new Date('2026-12-19T07:00:00Z')
    expect(readCohort('Năm 1', 'Bạn học năm mấy?', at)).toBe('Khóa 5')
    expect(readCohort('2', 'Bạn học năm mấy?', at)).toBe('Khóa 4')
    expect(readCohort('Năm nhất', 'Khóa', at)).toBe('Khóa 5')
    expect(readCohort('K5', 'Khóa', at)).toBe('Khóa 5')
    expect(readCohort('SE2026', 'Khóa', at)).toBe('SE2026')
    expect(readCohort('', 'Khóa', at)).toBeNull()
  })

  it('chỉ nhận lời đồng ý ghi rõ', () => {
    for (const yes of ['Đồng ý', 'Mình đồng ý cho CLB giữ thông tin, không chia sẻ ra ngoài', 'Có', 'Yes', 'TRUE']) expect(isConsent(yes)).toBe(true)
    for (const no of ['', 'Không', 'Không đồng ý', 'Chưa', 'No', 'abc']) expect(isConsent(no)).toBe(false)
  })

  it('câu lựa chọn khớp theo chữ, ý khác giữ nguyên chữ', () => {
    const question: Question = { id: 'ranh', type: 'multiple_choice', label: 'Bạn rảnh lúc nào?', required: false, hidden: false, options: [{ id: 't7', label: 'Thứ Bảy' }] }
    expect(questionFor('  Bạn rảnh  lúc nào? ', [question])).toBe(question)
    expect(answerFor(question, 'Thứ bảy;Chiều thứ Tư;')).toEqual(['t7', 'other:Chiều thứ Tư'])
    expect(questionFor('Câu mới', [question])).toMatchObject({ hidden: true, type: 'long_text', label: 'Câu mới' })
  })
})

describe('Nhập đơn từ tệp', () => {
  it('đọc tệp trả tên cột và cách ghép đoán sẵn', async () => {
    const response = await call('POST', '/validate', { text: csv(line()) })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ headers: HEAD, rowCount: 1, columns: COLUMNS })
  })

  it('từ chối: chưa đăng nhập 401, trưởng ban 403, đợt không có 404, thiếu cột bắt buộc 422, đợt lưu trữ 409', async () => {
    const text = csv(line())
    for (const [method, path] of [['GET', ''], ['POST', '/validate'], ['POST', '/commit'], ['POST', '/cleanup']] as const) {
      expect((await call(method, path, method === 'POST' ? { text } : undefined, null)).statusCode).toBe(401)
      expect((await call(method, path, method === 'POST' ? { text } : undefined, manager)).statusCode).toBe(403)
    }
    expect((await preview(text, {}, 'khong-co')).statusCode).toBe(404)
    const missing = await preview(text, { columns: COLUMNS.map((column) => (column === 'consent' ? 'skip' : column)) })
    expect(missing.statusCode).toBe(422)
    expect(missing.json().issues[0].message).toContain('Lời đồng ý')
    expect((await call('POST', '/validate', { text: 'chỉ một dòng' })).statusCode).toBe(422)
    expect((await commit(text, 1, await makeRound('ARCHIVED'))).statusCode).toBe(409)
  })

  it('xem trước: giữ bản nộp sau, thiếu Zalo vẫn nhập, thiếu lời đồng ý hay sai email thì không; chưa ghi gì', async () => {
    const id = await makeRound()
    const text = csv(
      line({ name: 'Trần Đức Huy', key: 'huy', at: ago(6) }),
      line({ name: 'Trần Đức Huy', key: 'huy', at: ago(3) }),
      line({ name: 'Mai Thanh Trúc', phone: '' }),
      line({ name: 'Không Đồng Ý', consent: '' }),
      line({ name: 'Sai Email', email: 'ai-do@gmail.com' }),
      line({ name: 'Tương Lai', at: new Date(Date.now() + 5 * DAY) }),
      line({ name: 'Ban Lạ', department: 'Ban Thể thao' }),
    )
    const body = (await preview(text, {}, id)).json()
    expect(body).toMatchObject({ total: 7, ready: 3, duplicates: 1, missingPhone: 1, skipped: 3 })
    const results = Object.fromEntries(body.notes.map(({ name, result }: { name: string; result: string }) => [name, result]))
    expect(results).toMatchObject({ 'Mai Thanh Trúc': 'Vẫn nhập đơn', 'Không Đồng Ý': 'Không nhập', 'Sai Email': 'Không nhập', 'Tương Lai': 'Không nhập', 'Ban Lạ': 'Để chưa chọn ban' })
    expect(results['Trần Đức Huy']).toBe(`Giữ bản ${vn(ago(3)).slice(0, 5)}`)
    expect(await db.membershipApplication.count({ where: { recruitmentRoundId: id } })).toBe(0)
  })

  it('bản nộp sau rút lại lời đồng ý thì không nhập bản cũ', async () => {
    const id = await makeRound()
    expect((await preview(csv(line({ key: 'rut', at: ago(6) }), line({ key: 'rut', at: ago(2), consent: 'Không' })), {}, id)).json()).toMatchObject({ ready: 0, duplicates: 1, skipped: 1 })
  })

  it('nhập: giữ ngày nộp và lời đồng ý gốc, câu lạ thành câu ẩn, không gửi email; bấm hai lần không ra đơn đôi', async () => {
    const id = await makeRound()
    const at = ago(4)
    const text = csv(line({ key: 'mot', at, phone: '900000112' }), line({ key: 'hai', department: 'Mình chưa rõ' }))
    const results = await Promise.all([commit(text, 2, id), commit(text, 2, id)])
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409])

    const rows = await db.membershipApplication.findMany({ where: { recruitmentRoundId: id }, orderBy: { submittedAt: 'asc' } })
    expect(rows).toHaveLength(2)
    const cohort = `Khóa ${schoolYearOf(at) - 2021}`
    expect(rows[0]).toMatchObject({ status: 'NEW', source: 'IMPORT', submittedAt: at, phoneNumber: '0900000112', cohort, desiredDepartmentId: dept })
    expect(rows[1]!.desiredDepartmentId).toBeNull()
    expect(await db.consentRecord.findFirst({ where: { subjectId: rows[0]!.id } })).toMatchObject({ grantedAt: at, policyVersion: 'bieu-mau-ngoai', purpose: 'RECRUITMENT_PROCESSING' })
    expect(await db.notificationDelivery.count({ where: { refId: { in: rows.map((row) => row.id) } } })).toBe(0)

    const round = await db.recruitmentRound.findUniqueOrThrow({ where: { id } })
    const [added] = (round.questions as unknown as Question[]).filter(({ hidden }) => hidden)
    expect(added!.label).toBe('Bạn biết APC từ đâu?')
    expect((round.questionsDraft as unknown as Question[]).map((question) => question.id)).toEqual(['vi-sao', added!.id])
    expect(rows[0]!.answers).toEqual({ [added!.id]: 'Bạn bè rủ' })
    const shown = await app.inject({ method: 'GET', url: `/public/recruitment-rounds/${round.slug}` })
    expect(shown.body).not.toContain('Bạn biết APC từ đâu?')

    // Nhập thêm tệp mới hơn: bạn đã có đơn thì giữ đơn cũ, câu hỏi thêm không bị lặp.
    const more = csv(line({ key: 'mot', at: ago(1) }), line({ key: 'ba' }))
    expect((await preview(more, {}, id)).json()).toMatchObject({ ready: 1, duplicates: 1 })
    expect((await commit(more, 1, id)).json()).toEqual({ imported: 1 })
    expect(((await db.recruitmentRound.findUniqueOrThrow({ where: { id } })).questions as unknown[]).length).toBe(2)
  })

  it('đánh dấu đã xóa tệp ở ngoài: ghi ai, lúc nào; nhập thêm thì phải đánh dấu lại; chưa nhập thì 409', async () => {
    const id = await makeRound()
    expect((await call('POST', '/cleanup', {}, board, id)).statusCode).toBe(409)
    await commit(csv(line()), 1, id)
    expect((await call('GET', '', undefined, board, id)).json()).toMatchObject({ cleaned: null })
    const cleaned = await call('POST', '/cleanup', {}, board, id)
    expect(cleaned.json().cleaned).toMatchObject({ by: 'Người nhap-board' })
    expect((await call('POST', '/cleanup', {}, board, id)).json()).toEqual(cleaned.json())
    await commit(csv(line()), 1, id)
    expect((await call('GET', '', undefined, board, id)).json()).toMatchObject({ cleaned: null })
  })
})
