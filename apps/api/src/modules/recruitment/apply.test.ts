import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'

const config = loadConfig({ NODE_ENV: 'test', APPLY_MAX_PER_IP: '500' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000
/** Số thử không trùng giữa các lượt chạy. */
const phone = `09${String(randomInt(1e8)).padStart(8, '0')}`

let deptA: string
let deptB: string
let creatorId: string
let roundId: string
let strictRoundId: string
const slug = `nop-don-${tag}`
const strictSlug = `phai-chon-ban-${tag}`

const post = (url: string, payload: object, headers: Record<string, string> = {}, server = app) =>
  server.inject({ method: 'POST', url, headers: { origin: config.WEB_URL, ...headers }, payload })

let count = 0
const form = (extra: object = {}) => {
  count += 1
  return {
    applicantName: 'Lê Ngọc Hân',
    applicantEmail: `don-${count}-${tag}@st.umt.edu.vn`,
    studentId: `D${count}-${tag}`,
    cohort: 'Khóa 5',
    major: 'Công nghệ thông tin',
    phoneNumber: '+84 900 000 056',
    desiredDepartmentId: deptA,
    answers: { chung: 'Muốn làm sản phẩm thật' },
    consent: true,
    ...extra,
  }
}
const apply = (body: object, key: string = randomUUID(), to = slug) => post(`/public/recruitment-rounds/${to}/applications`, body, { 'idempotency-key': key })
const wrongFields = (response: { json: () => { issues: { path: string[] }[] } }) => response.json().issues.map((issue) => issue.path.join('.'))

beforeAll(async () => {
  await app.ready()
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `na-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `nb-${tag}` } })).id
  creatorId = (await db.user.create({ data: { username: `nd-${tag}`, email: `nd-${tag}@test.local`, fullName: 'Người mở đợt', passwordHash: 'dummy', status: 'ACTIVE' } })).id
  const round = {
    description: 'Mô tả',
    status: 'OPEN' as const,
    opensAt: new Date(Date.now() - DAY),
    closesAt: new Date(Date.now() + 7 * DAY),
    resultsBy: new Date(Date.now() + 9 * DAY),
    createdById: creatorId,
    departments: { connect: [{ id: deptA }, { id: deptB }] },
    questions: [
      { id: 'chung', type: 'long_text', label: 'Vì sao bạn muốn vào APC?', required: true, options: [] },
      { id: 'rieng', type: 'link', label: 'Link sản phẩm', required: true, options: [], departmentId: deptB },
    ],
  }
  roundId = (await db.recruitmentRound.create({ data: { ...round, title: `Đợt ${tag}`, slug } })).id
  strictRoundId = (await db.recruitmentRound.create({ data: { ...round, title: `Đợt chọn ban ${tag}`, slug: strictSlug, allowUndecided: false } })).id
})

afterAll(async () => {
  const where = { recruitmentRoundId: { in: [roundId, strictRoundId] } }
  const ids = (await db.membershipApplication.findMany({ where, select: { id: true } })).map(({ id }) => id)
  await db.notificationDelivery.deleteMany({ where: { refId: { in: ids } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
  await db.applicationStatusHistory.deleteMany({ where: { applicationId: { in: ids } } })
  await db.membershipApplication.deleteMany({ where })
  await db.recruitmentRound.deleteMany({ where: { id: { in: [roundId, strictRoundId] } } })
  await db.recruitmentReminder.deleteMany({ where: { phoneNumber: phone } })
  await db.user.delete({ where: { id: creatorId } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB] } } })
  await app.close()
})

describe('nộp đơn', () => {
  it('lưu số Zalo gọn 10 số, trả lại đúng những gì màn nộp xong cần, không thừa trường', async () => {
    const response = await apply(form())
    expect(response.statusCode).toBe(201)
    const receipt = response.json()
    expect(Object.keys(receipt).sort()).toEqual(['applicantEmail', 'phoneNumber', 'profileCode', 'resultsBy'])
    expect(receipt.phoneNumber).toBe('0900000056')
    const row = await db.membershipApplication.findUniqueOrThrow({ where: { profileCode: receipt.profileCode } })
    expect(row).toMatchObject({ phoneNumber: '0900000056', cohort: 'Khóa 5', desiredDepartmentId: deptA, status: 'NEW', faculty: null })
  })

  it('ô sai thì 422 đúng tên ô: email ngoài trường, thiếu Zalo, khóa, ngành', async () => {
    const response = await apply(form({ applicantEmail: `x-${tag}@st.umt.edu.vm`, phoneNumber: '12345', cohort: 'K24', major: '' }))
    expect(response.statusCode).toBe(422)
    expect(wrongFields(response).sort()).toEqual(['applicantEmail', 'cohort', 'major', 'phoneNumber'])
  })

  it('"Mình chưa rõ" chỉ nhận khi đợt cho phép', async () => {
    const accepted = await apply(form({ desiredDepartmentId: null }))
    expect(accepted.statusCode).toBe(201)
    const row = await db.membershipApplication.findUniqueOrThrow({ where: { profileCode: accepted.json().profileCode } })
    expect(row.desiredDepartmentId).toBeNull()

    const refused = await apply(form({ desiredDepartmentId: null }), undefined, strictSlug)
    expect(refused.statusCode).toBe(422)
    expect(wrongFields(refused)).toEqual(['desiredDepartmentId'])
  })

  it('câu riêng của ban: chọn ban đó thì phải trả lời, ban khác thì bỏ qua', async () => {
    const missing = await apply(form({ desiredDepartmentId: deptB }))
    expect(missing.statusCode).toBe(422)
    expect(wrongFields(missing)).toEqual(['answers.rieng'])

    const other = await apply(form({ answers: { chung: 'Có', rieng: 'behance.net/ngochan' } }))
    const row = await db.membershipApplication.findUniqueOrThrow({ where: { profileCode: other.json().profileCode } })
    expect(row.answers).toEqual({ chung: 'Có' })
  })

  it('đã có đơn: 409 một câu chung, đơn cũ giữ nguyên, không có đơn mới', async () => {
    const first = form()
    const { profileCode } = (await apply(first)).json()
    for (const again of [form({ applicantEmail: first.applicantEmail }), form({ studentId: first.studentId })]) {
      const response = await apply(again)
      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({ reason: 'duplicate' })
      expect(response.json()).not.toHaveProperty('field')
    }
    const rows = await db.membershipApplication.findMany({ where: { recruitmentRoundId: roundId, OR: [{ applicantEmail: first.applicantEmail }, { studentId: first.studentId }] } })
    expect(rows.map((row) => row.profileCode)).toEqual([profileCode])
  })

  it('đã rút thì nộp lại được: dùng lại dòng cũ, mã mới, mã cũ hết hiệu lực, bỏ kết quả cũ, giữ ghi chú', async () => {
    const first = form()
    const { profileCode } = (await apply(first)).json()
    const before = await db.membershipApplication.update({
      where: { profileCode },
      data: { status: 'WITHDRAWN', internalNote: 'Đã gọi', decision: 'WAITLIST', decidedAt: new Date(), resultNotifiedAt: new Date() },
    })

    const again = await apply({ ...first, phoneNumber: '0900000057', desiredDepartmentId: null })
    expect(again.statusCode).toBe(201)
    expect(again.json().profileCode).not.toBe(profileCode)
    const row = await db.membershipApplication.findUniqueOrThrow({ where: { id: before.id }, include: { statusHistories: true } })
    expect(row).toMatchObject({ profileCode: again.json().profileCode, status: 'NEW', phoneNumber: '0900000057', desiredDepartmentId: null, decision: null, resultNotifiedAt: null, internalNote: 'Đã gọi' })
    expect(row.statusHistories).toMatchObject([{ fromStatus: 'WITHDRAWN', toStatus: 'NEW' }])
    expect(await db.consentRecord.count({ where: { subjectType: 'APPLICATION', subjectId: row.id } })).toBe(2)
    expect((await post('/public/applications/withdraw', { email: first.applicantEmail, code: profileCode })).statusCode).toBe(404)

    // Đơn vừa nộp lại không còn là đơn đã rút: nộp thêm lần nữa thì 409.
    expect((await apply(first)).statusCode).toBe(409)
  })

  it('nộp lại bằng email khác, ban khác: thư chưa gửi về email mới, ban cũ không còn thấy thư nào', async () => {
    const first = form()
    const { profileCode } = (await apply(first)).json()
    const { id } = await db.membershipApplication.findUniqueOrThrow({ where: { profileCode } })
    const interview = await db.interview.create({ data: { applicationId: id, startAt: new Date(), endAt: new Date(), mode: 'IN_PERSON', createdById: creatorId } })
    const old = { recipient: first.applicantEmail, departmentId: deptA }
    await db.notificationDelivery.createMany({
      data: [
        { ...old, type: 'APPLICATION_STATUS', refType: 'APPLICATION', refId: id, status: 'SENT' },
        { ...old, type: 'APPLICATION_INTERVIEW', refType: 'INTERVIEW', refId: interview.id, status: 'FAILED' },
      ],
    })
    expect((await post('/public/applications/withdraw', { email: first.applicantEmail, code: profileCode })).statusCode).toBe(200)

    const { applicantEmail } = form()
    expect((await apply({ ...first, applicantEmail, desiredDepartmentId: null })).statusCode).toBe(201)
    const mails = await db.notificationDelivery.findMany({ where: { refId: { in: [id, interview.id] } } })
    expect(mails).toHaveLength(5)
    for (const mail of mails) expect(mail).toMatchObject({ departmentId: null, recipient: mail.status === 'SENT' ? first.applicantEmail : applicantEmail })
    await db.notificationDelivery.deleteMany({ where: { refId: interview.id } })
  })

  it('email trùng một đơn, MSSV trùng đơn khác thì không ghi đè đơn nào', async () => {
    const [one, two] = [form(), form()]
    for (const body of [one, two]) {
      const { profileCode } = (await apply(body)).json()
      await db.membershipApplication.update({ where: { profileCode }, data: { status: 'WITHDRAWN' } })
    }
    expect((await apply({ ...one, studentId: two.studentId })).statusCode).toBe(409)
  })

  it('giới hạn lượt theo địa chỉ mạng đọc từ cấu hình', async () => {
    const small = buildApp(loadConfig({ NODE_ENV: 'test', APPLY_MAX_PER_IP: '1' }))
    const body = { fullName: 'A', phoneNumber: 'sai', consent: true }
    expect((await post('/public/recruitment-reminders', body, {}, small)).statusCode).toBe(422)
    expect((await post('/public/recruitment-reminders', body, {}, small)).statusCode).toBe(429)
    await small.close()
  })
})

describe('nhắc khi mở đợt', () => {
  const body = { fullName: 'Cao Minh Thư', phoneNumber: phone, consent: true }

  it('ghi tên hai lần vẫn một dòng và cùng dạng phản hồi; ghi lại sau khi đã nhắn thì được nhắc tiếp', async () => {
    const first = await post('/public/recruitment-reminders', body)
    expect(first.statusCode).toBe(201)
    expect(Object.keys(first.json())).toEqual(['code'])
    await db.recruitmentReminder.update({ where: { phoneNumber: phone }, data: { contactedAt: new Date() } })

    const second = await post('/public/recruitment-reminders', { ...body, phoneNumber: `+84${phone.slice(1)}` })
    expect(second.statusCode).toBe(201)
    expect(second.json()).toEqual(first.json())
    const row = await db.recruitmentReminder.findUniqueOrThrow({ where: { phoneNumber: phone } })
    expect(row).toMatchObject({ fullName: 'Cao Minh Thư', contactedAt: null, source: 'Trang Gia nhập' })
  })

  it('chưa đồng ý hoặc số sai thì 422, không lưu gì', async () => {
    const response = await post('/public/recruitment-reminders', { ...body, phoneNumber: '0123', consent: false })
    expect(response.statusCode).toBe(422)
    expect(wrongFields(response).sort()).toEqual(['consent', 'phoneNumber'])
  })

  it('tự xóa tên bằng mã: xóa hẳn dòng và thu hồi đồng ý; mã sai hoặc xóa lần hai thì 404', async () => {
    const row = await db.recruitmentReminder.findUniqueOrThrow({ where: { phoneNumber: phone } })
    expect((await post('/public/recruitment-reminders/cancel', { code: `sai-${tag}` })).statusCode).toBe(404)
    expect((await post('/public/recruitment-reminders/cancel', { code: row.code })).statusCode).toBe(200)
    expect(await db.recruitmentReminder.count({ where: { id: row.id } })).toBe(0)
    expect(await db.consentRecord.count({ where: { subjectId: row.id, revokedAt: null } })).toBe(0)
    expect((await post('/public/recruitment-reminders/cancel', { code: row.code })).statusCode).toBe(404)
    await db.consentRecord.deleteMany({ where: { subjectId: row.id } })
  })
})
