import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

// Sơ kết và đánh giá. Postgres thật, người dùng giả qua header x-test-user, năm xa để không đụng tệp test khác.
const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const YEAR = 2074
const LOCKED = 2065
const EMPTY = 2091
const YEARS = [YEAR, LOCKED, EMPTY]
const at = (day: string) => new Date(`${day}T18:00:00+07:00`)

type UserKey = 'manager' | 'board' | 'member' | 'tech' | 'other' | 'paused'
const KEYS: UserKey[] = ['manager', 'board', 'member', 'tech', 'other', 'paused']
const users = {} as Record<UserKey, AuthUser>
const departments: string[] = []
let app: ReturnType<typeof buildApp>

const call = (user: UserKey | null, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, ...(payload && { payload }), headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })
const report = (term: number | string, year: number | string = YEAR) => `/admin/years/${year}/reports/${term}`
const reviews = (term: number | string, year: number | string = YEAR) => `/admin/years/${year}/reviews/${term}`

async function makeEvent(title: string, startAt: Date, data: Record<string, unknown> = {}, present: UserKey[] = [], absent: UserKey[] = []) {
  const event = await db.event.create({
    data: { title, slug: `sk-${randomUUID()}`, description: 'Buổi thử.', eventType: 'Workshop', status: 'ENDED', audience: 'CLUB', startAt, endAt: new Date(startAt.getTime() + 3_600_000), attendanceFinalizedAt: startAt, createdById: users.board.id, ...data },
  })
  await db.eventRegistration.createMany({
    data: [...present.map((key) => [key, 'PRESENT'] as const), ...absent.map((key) => [key, 'ABSENT'] as const)].map(([key, attendanceStatus]) => ({ eventId: event.id, userId: users[key].id, attendanceStatus, registrationCode: randomUUID() })),
  })
  return event
}

beforeAll(async () => {
  app = buildApp(config, createMemoryStorage())
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()
  for (const key of ['a', 'b']) departments.push((await db.department.create({ data: { name: `Ban ${key} ${tag}`, code: `sk-${key}-${tag}` } })).id)
  for (const key of KEYS) {
    const departmentId = departments[key === 'other' ? 1 : 0]!
    const { id } = await db.user.create({
      data: { username: `sk-${key}-${tag}`, email: `sk-${key}-${tag}@test.local`, passwordHash: 'x', fullName: `Bạn ${key} ${tag}`, status: 'ACTIVE', mustChangePassword: false, departmentId, phoneNumber: '0900000180', memberStatus: key === 'paused' ? 'PAUSED' : 'ACTIVE' },
    })
    const role = { manager: 'DEPARTMENT_MANAGER', board: 'BOARD', tech: 'TECH_ADMIN' }[key as string] as 'BOARD' | undefined
    users[key] = { id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...(role ? [{ role, departmentId: key === 'manager' ? departmentId : null }] : [])] }
  }
  const members = { create: (['manager', 'member', 'other'] as const).map((key) => ({ userId: users[key].id, departmentId: users[key].departmentId })) }
  await db.clubYear.create({ data: { startYear: YEAR, status: 'PLANNED', members } })
  await db.clubYear.create({ data: { startYear: LOCKED, status: 'CLOSED', closedAt: new Date(), lockedAt: new Date(), finalStats: { members: 12, programs: 9 }, manualStats: { visits: 'Hơn 500' }, members: { create: { userId: users.member.id } } } })
})

afterAll(async () => {
  await app.close()
  const ids = KEYS.map((key) => users[key].id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.exportFile.deleteMany({ where: { createdById: { in: ids } } })
  const inYears = { where: { year: { in: YEARS } } }
  await db.certificate.deleteMany({ where: { userId: { in: ids } } })
  await db.memberReview.deleteMany(inYears)
  await db.yearProgram.deleteMany(inYears)
  await db.semesterReport.deleteMany(inYears)
  await db.clubYearMember.deleteMany(inYears)
  await db.clubYear.deleteMany({ where: { startYear: { in: YEARS } } })
  const mine = { createdById: { in: ids } }
  await db.eventRegistration.deleteMany({ where: { event: mine } })
  await db.event.deleteMany({ where: mine })
  await db.post.deleteMany({ where: { authorId: { in: ids } } })
  await db.project.deleteMany({ where: mine })
  await db.recruitmentRound.deleteMany({ where: mine })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { id: { in: departments } } })
})

describe('quyền', () => {
  it('sơ kết và chốt đánh giá chỉ Ban Chủ nhiệm; chọn mức thì có thêm quản lý ban', async () => {
    const boardOnly = [
      ['GET', report(1)],
      ['PATCH', report(1)],
      ['POST', `${report(1)}/copy`],
      ['POST', `${report(1)}/export`],
      ['PATCH', `/admin/years/${YEAR}/targets`],
      ['POST', `${reviews(1)}/finalize`],
      ['POST', `${reviews(1)}/certificates`],
    ] as const
    const reviewer = [
      ['GET', reviews(1)],
      ['PUT', `${reviews(1)}/khong-co`],
      ['POST', `${reviews(1)}/fill`],
    ] as const
    for (const [method, url] of [...boardOnly, ...reviewer]) {
      const payload = method === 'GET' ? undefined : {}
      expect((await call(null, method, url, payload)).statusCode, url).toBe(401)
      for (const user of ['member', 'tech'] as const) expect((await call(user, method, url, payload)).statusCode, `${user} ${url}`).toBe(403)
    }
    for (const [method, url] of boardOnly) expect((await call('manager', method, url, method === 'GET' ? undefined : {})).statusCode, url).toBe(403)
  })

  it('học kỳ hoặc năm sai dạng thì 404', async () => {
    for (const url of [report(4), report('x'), report(1, 'abc'), reviews(0), reviews(4)]) expect((await call('board', 'GET', url)).statusCode, url).toBe(404)
  })
})

describe('sơ kết', () => {
  it('chỉ xem thì không tạo dòng nào; học kỳ 2 chờ có ngày bắt đầu', async () => {
    expect((await call('board', 'GET', report(1, EMPTY))).json()).toMatchObject({ year: EMPTY, term: 1, ready: true, terms: [1, 0], rows: [], stats: { programs: 0, visits: 0, members: null } })
    expect((await call('board', 'GET', report(2, EMPTY))).json()).toMatchObject({ ready: false, rows: [] })
    expect(await db.clubYear.count({ where: { startYear: EMPTY } })).toBe(0)
    expect((await call('board', 'PATCH', report(2, EMPTY), { fanpagePosts: 3, updatedAt: null })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${report(2, EMPTY)}/export`)).statusCode).toBe(409)
  })

  it('đặt chỉ tiêu và ngày học kỳ; ngày sai thì 422 đúng ô, bản cũ thì 409', async () => {
    const { yearUpdatedAt } = (await call('board', 'GET', report(1))).json()
    const body = { programs: 11, visits: 200, members: 20, posts: 40, semester2StartsAt: `${YEAR + 1}-01-04`, semester3StartsAt: `${YEAR + 1}-05-10`, updatedAt: yearUpdatedAt }
    const url = `/admin/years/${YEAR}/targets`
    for (const [wrong, field] of [
      [{ semester2StartsAt: `${YEAR + 1}-09-02` }, 'semester2StartsAt'],
      [{ semester2StartsAt: null }, 'semester2StartsAt'],
      [{ semester3StartsAt: `${YEAR + 1}-01-02` }, 'semester3StartsAt'],
      [{ programs: -1 }, 'programs'],
    ] as const) {
      const response = await call('board', 'PATCH', url, { ...body, ...wrong })
      expect(response.statusCode, JSON.stringify(wrong)).toBe(422)
      expect(response.json().issues[0].path).toEqual([field])
    }
    expect((await call('board', 'PATCH', url, body)).statusCode).toBe(200)
    expect((await call('board', 'PATCH', url, { ...body, programs: 1 })).statusCode).toBe(409)
    expect((await call('board', 'GET', report(1))).json()).toMatchObject({ terms: [1, 2, 3, 0], targets: { programs: 11, visits: 200, members: 20, posts: 40 } })
  })

  it('đếm đúng kỳ: chỉ buổi của CLB đã xong, có mặt ở buổi đã chốt, dự án đã bàn giao', async () => {
    const first = await makeEvent('Kỳ một', at(`${YEAR}-10-10`), { dossierUrl: 'https://example.com/ho-so' }, ['member', 'board'], ['manager'])
    await db.surveyResponse.createMany({ data: [4, 5].map((rating) => ({ eventId: first.id, rating })) })
    await makeEvent('Chưa chốt', at(`${YEAR}-11-10`), { attendanceFinalizedAt: null }, ['member'])
    await makeEvent('Kỳ hai', at(`${YEAR + 1}-02-10`), {}, ['member'])
    await makeEvent('Họp ban', at(`${YEAR}-10-12`), { audience: 'DEPARTMENT', departmentId: departments[0] }, ['member'])
    await makeEvent('Sinh hoạt tuần', at(`${YEAR}-10-13`), { seriesName: 'Sinh hoạt tuần' }, ['member'])
    await makeEvent('Đã hủy', at(`${YEAR}-10-14`), { status: 'CANCELLED', cancelReason: 'Mưa' })
    // Buổi của kế hoạch năm này nhưng rơi vào tháng 10 năm sau: tính vào kỳ cuối.
    const late = await makeEvent('Trễ năm', at(`${YEAR + 1}-10-05`), {}, ['member'])
    const project = (title: string) => db.project.create({ data: { title, slug: `sk-${randomUUID()}`, description: 'x', createdById: users.board.id } })
    const [done, doing] = [await project('Đã giao'), await project('Đang làm')]
    const month = (value: string) => new Date(`${value}-01T00:00:00Z`)
    await db.yearProgram.createMany({
      data: [
        { year: YEAR, title: 'Trễ năm', month: month(`${YEAR + 1}-10`), eventId: late.id },
        { year: YEAR, title: 'Dự án xong', month: month(`${YEAR}-12`), projectId: done.id, status: 'DONE' },
        { year: YEAR, title: 'Dự án dở', month: month(`${YEAR}-12`), projectId: doing.id },
      ],
    })
    const post = (scope: 'PUBLIC' | 'INTERNAL', publishedAt: Date) => ({ title: 'Bài', slug: `sk-${randomUUID()}`, summary: 'x', content: 'x', category: 'Tin CLB', scope, status: 'PUBLISHED' as const, publishedAt, authorId: users.member.id })
    await db.post.createMany({ data: [post('PUBLIC', at(`${YEAR}-10-20`)), post('INTERNAL', at(`${YEAR}-10-20`)), post('PUBLIC', at(`${YEAR + 1}-03-01`))] })

    const one = (await call('board', 'GET', report(1))).json()
    expect(one.stats).toMatchObject({ programs: 3, events: 2, projects: 1, visits: 2, webPosts: 1, posts: 1 })
    expect(one.rows.map((row: { title: string; counted: boolean }) => [row.title, row.counted])).toEqual([['Kỳ một', true], ['Chưa chốt', true], ['Đã giao', true], ['Đang làm', false]])
    expect(one.rows[0]).toMatchObject({ present: 2, registered: 3, rating: 4.5, dossierUrl: 'https://example.com/ho-so' })
    expect(one.rows[1]).toMatchObject({ present: null })
    expect((await call('board', 'GET', report(2))).json().stats).toMatchObject({ programs: 1, visits: 1, webPosts: 1 })
    expect((await call('board', 'GET', report(3))).json().rows.map((row: { title: string }) => row.title)).toEqual(['Trễ năm', 'Đang làm'])
    expect((await call('board', 'GET', report(0))).json().stats).toMatchObject({ programs: 5, events: 4, projects: 1, visits: 4, webPosts: 2 })
  })

  it('đợt tuyển: không tính đơn đã rút, đợt cũ lấy số nhập tay', async () => {
    const round = (opensAt: Date, data: Record<string, unknown> = {}) =>
      db.recruitmentRound.create({ data: { title: 'Đợt', slug: `sk-${randomUUID()}`, description: 'x', status: 'CLOSED', opensAt, closesAt: opensAt, clubYear: YEAR, createdById: users.board.id, ...data } })
    const open = await round(at(`${YEAR}-11-01`))
    await round(at(`${YEAR + 1}-02-01`), { importedStats: { applications: 18, accepted: 16 } })
    await db.membershipApplication.createMany({
      data: (['ACCEPTED', 'NEW', 'WITHDRAWN'] as const).map((status, index) => ({ profileCode: randomUUID(), recruitmentRoundId: open.id, applicantName: 'Bạn', applicantEmail: `${index}-${tag}@st.umt.edu.vn`, studentId: `${index}${tag}`, status })),
    })
    expect((await call('board', 'GET', report(1))).json().recruitment).toEqual({ rounds: 1, applications: 2, accepted: 1, retentionDue: false })
    expect((await call('board', 'GET', report(2))).json().recruitment).toMatchObject({ rounds: 1, applications: 18, accepted: 16 })
    await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: open.id } })
  })

  it('tự lưu phần nhập tay, chép giữ nguyên văn; người sửa sau bằng bản cũ thì 409', async () => {
    const saved = await call('board', 'PATCH', report(1), { fanpagePosts: 4, fanpageFollowers: 900, strengths: ' Đều tay ', updatedAt: null })
    expect(saved.statusCode, saved.body).toBe(200)
    expect((await call('board', 'PATCH', report(1), { strengths: 'Ghi đè', updatedAt: null })).statusCode).toBe(409)
    expect((await call('board', 'PATCH', report(1), { fanpagePosts: 1.5, updatedAt: saved.json().updatedAt })).statusCode).toBe(422)

    const view = (await call('board', 'GET', report(1))).json()
    expect(view).toMatchObject({ report: { strengths: 'Đều tay', fanpagePosts: 4 }, stats: { posts: 5 }, copied: null })
    expect(view.text).toContain(`BÁO CÁO HỌC KỲ 1, NĂM HỌC ${YEAR}-${YEAR + 1}`)
    expect(view.text).toContain('1. Kỳ một, 10/10/2074, Workshop, 2 trên 3 bạn, hài lòng 4,5 trên 5, https://example.com/ho-so')
    expect(view.text).not.toContain('Đang làm')

    expect((await call('board', 'POST', `${report(1)}/copy`, { text: view.text })).statusCode).toBe(200)
    // Chép không làm bản đang gõ dở thành bản cũ.
    expect((await call('board', 'PATCH', report(1), { weaknesses: 'Giấy tờ trễ', updatedAt: saved.json().updatedAt })).statusCode).toBe(200)
    expect((await call('board', 'GET', report(1))).json().copied.text).toBe(view.text)
    // Cả năm chưa ghi thì cộng từ các học kỳ.
    expect((await call('board', 'GET', report(0))).json()).toMatchObject({ fallback: { fanpagePosts: 4, fanpageFollowers: 900 }, stats: { fanpagePosts: 4 } })
  })

  it('tải CSV có nhật ký', async () => {
    const response = await call('board', 'POST', `${report(1)}/export`)
    expect(response.statusCode, response.body).toBe(201)
    expect(response.json()).toMatchObject({ status: 'READY', filename: `so-ket-hoc-ky-1-${YEAR}-${YEAR + 1}.csv` })
    expect(await db.auditLog.count({ where: { action: 'year.export', targetId: response.json().id } })).toBe(1)
  })

  it('đính tệp đã nộp: tài liệu không có thật thì 422', async () => {
    const { updatedAt } = (await call('board', 'GET', report(1))).json().report
    expect((await call('board', 'PATCH', report(1), { submittedDocumentId: 'khong-co', updatedAt })).statusCode).toBe(422)
    const document = await db.document.create({ data: { title: 'Báo cáo đã nộp', category: 'Báo cáo', scope: 'CLUB', linkUrl: 'https://example.com/bc', createdById: users.board.id } })
    expect((await call('board', 'PATCH', report(1), { submittedDocumentId: document.id, updatedAt })).statusCode).toBe(200)
    expect((await call('board', 'GET', report(1))).json().submittedDocument).toMatchObject({ id: document.id, title: 'Báo cáo đã nộp' })
    await db.document.delete({ where: { id: document.id } })
  })

  it('năm đã chốt: xem được số đã chốt, không sửa được', async () => {
    expect((await call('board', 'GET', report(0, LOCKED))).json()).toMatchObject({ locked: true, stats: { programs: 9, visits: 'Hơn 500', members: 12 } })
    expect((await call('board', 'PATCH', report(0, LOCKED), { strengths: 'x', updatedAt: null })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${report(0, LOCKED)}/copy`, { text: 'x' })).statusCode).toBe(409)
  })
})

describe('đánh giá học kỳ', () => {
  type Item = { id: string; present: number; total: number; work: string | null; suggestion: string; paused: boolean; review: { level: string; praised: boolean; praise: string | null; updatedAt: string; certified: boolean } | null }
  const list = async (user: UserKey, term: number | string = 1, year: number | string = YEAR) => (await call(user, 'GET', reviews(term, year))).json() as { items: Item[]; canEdit: boolean; canFinalize: boolean; finalizedAt: string | null }
  const put = (user: UserKey, target: UserKey, payload: Record<string, unknown>) => call(user, 'PUT', `${reviews(1)}/${users[target].id}`, payload)

  it('quản lý ban chỉ thấy ban mình; không trả số điện thoại, email', async () => {
    const mine = await call('manager', 'GET', reviews(1))
    expect(mine.json()).toMatchObject({ canEdit: true, canFinalize: false })
    expect((mine.json().items as Item[]).map((item) => item.id).sort()).toEqual([users.manager.id, users.member.id].sort())
    expect(mine.body).not.toMatch(/0900000180|@test\.local|phoneNumber/)
    expect((await list('board')).items).toHaveLength(3)
  })

  it('đếm buổi có mặt và kể việc đã làm trong kỳ', async () => {
    const event = await db.event.findFirstOrThrow({ where: { title: 'Kỳ một', createdById: users.board.id } })
    await db.eventOrganizer.create({ data: { eventId: event.id, userId: users.member.id, label: 'Đứng lớp', isLead: true } })
    // Hai buổi đã chốt của CLB: Kỳ một và Sinh hoạt tuần.
    const items = (await list('board')).items
    expect(items.find((item) => item.id === users.member.id)).toMatchObject({ present: 2, total: 2, work: 'Phụ trách 1 buổi, viết 1 bài', suggestion: 'Đi đủ 2 buổi, phụ trách 1 buổi, viết 1 bài' })
    expect(items.find((item) => item.id === users.other.id)).toMatchObject({ present: 0, total: 2, work: null, review: null })
  })

  it('chọn mức; ngoài ban 404 như người không có; bản cũ 409; khen thì phải Tích cực', async () => {
    expect((await put('manager', 'other', { level: 'HIGH', updatedAt: null })).statusCode).toBe(404)
    expect((await call('manager', 'PUT', `${reviews(1)}/khong-co`, { level: 'HIGH', updatedAt: null })).statusCode).toBe(404)
    expect((await put('manager', 'member', { level: 'GIỎI', updatedAt: null })).statusCode).toBe(422)
    expect((await put('manager', 'member', { praised: true, updatedAt: null })).statusCode).toBe(409)

    const high = await put('manager', 'member', { level: 'HIGH', updatedAt: null })
    expect(high.json()).toMatchObject({ level: 'HIGH', praised: true, praise: null })
    expect((await put('board', 'member', { level: 'LOW', updatedAt: null })).statusCode).toBe(409)
    const reason = await put('board', 'member', { praise: 'Lo máy chiếu', updatedAt: high.json().updatedAt })
    expect(reason.json()).toMatchObject({ level: 'HIGH', praised: true, praise: 'Lo máy chiếu' })
    const steady = await put('board', 'member', { level: 'STEADY', updatedAt: reason.json().updatedAt })
    expect(steady.json()).toMatchObject({ level: 'STEADY', praised: false, praise: 'Lo máy chiếu' })
    expect((await put('board', 'member', { praised: true, updatedAt: steady.json().updatedAt })).statusCode).toBe(409)
  })

  it('đặt còn lại là Đều đặn: chỉ trong ban mình, không đè mức đã chọn', async () => {
    const low = await put('manager', 'manager', { level: 'LOW', updatedAt: null })
    expect(low.statusCode).toBe(200)
    expect((await call('manager', 'POST', `${reviews(1)}/fill`, { departmentId: departments[1] })).json()).toEqual({ count: 0 })
    expect((await call('manager', 'POST', `${reviews(1)}/fill`, {})).json()).toEqual({ count: 0 })
    expect((await call('board', 'POST', `${reviews(1)}/fill`, {})).json()).toEqual({ count: 1 })
    const levels = Object.fromEntries((await list('board')).items.map((item) => [item.id, item.review?.level]))
    expect(levels).toEqual({ [users.manager.id]: 'LOW', [users.member.id]: 'STEADY', [users.other.id]: 'STEADY' })
  })

  it('quản lý ban không tạo được năm học mới khi điền mức cho một năm chưa có ai', async () => {
    expect((await call('manager', 'POST', `${reviews(1, EMPTY)}/fill`, {})).json()).toEqual({ count: 0 })
    expect(await db.clubYear.count({ where: { startYear: EMPTY } })).toBe(0)
  })

  it('cấp giấy khen: bấm lại không cấp thêm, đổi lý do thì cấp lại cùng mã, thôi khen thì thu hồi', async () => {
    const issue = (user: UserKey = 'board', payload?: Record<string, unknown>) => call(user, 'POST', `${reviews(1)}/certificates`, payload)
    const reviewOf = async (user: UserKey) => (await list(user)).items.find((item) => item.id === users.member.id)!.review!
    expect((await issue()).json()).toEqual({ count: 0 })
    expect((await issue('board', { userId: users.other.id })).statusCode).toBe(422)

    expect((await put('board', 'member', { level: 'HIGH', updatedAt: (await reviewOf('board')).updatedAt })).json()).toMatchObject({ praised: true, certified: false })
    const twice = await Promise.all([issue(), issue()])
    expect(twice.map((response) => response.json().count).sort()).toEqual([0, 1])
    expect(await reviewOf('manager')).toMatchObject({ certified: true })
    const paper = await db.certificate.findFirstOrThrow({ where: { userId: users.member.id, kind: 'PRAISE' } })
    expect(paper).toMatchObject({ content: { year: YEAR, term: 1, reason: 'Lo máy chiếu' }, issuedById: users.board.id, revokedAt: null })
    expect(await db.memberNotice.count({ where: { userId: users.member.id, type: 'CERTIFICATE_READY', refId: paper.id } })).toBe(1)

    const mine = `/portal/certificates/${paper.id}`
    expect((await call('member', 'GET', mine)).json()).toMatchObject({ kind: 'PRAISE', event: null, tenure: null, praise: { term: 1, reason: 'Lo máy chiếu' } })
    expect((await call('other', 'GET', mine)).statusCode).toBe(404)
    expect((await call('member', 'GET', '/portal/me/journey')).json().praises).toMatchObject([{ certificateId: paper.id, year: YEAR, term: 1 }])
    expect((await call('other', 'GET', '/portal/me/journey')).json().praises).toEqual([])
    const verify = () => call(null, 'POST', '/public/certificates/verify', { code: paper.code })
    expect((await verify()).json()).toMatchObject({ valid: true, praise: { year: YEAR, term: 1 } })
    expect((await verify()).body).not.toContain('Lo máy chiếu')

    const { updatedAt } = await reviewOf('manager')
    expect((await put('manager', 'member', { level: 'LOW', updatedAt })).statusCode).toBe(409)
    const reworded = await put('manager', 'member', { praise: 'Lo máy chiếu cả kỳ', updatedAt })
    expect(reworded.json()).toMatchObject({ praised: true, certified: false })
    expect((await issue()).json()).toEqual({ count: 1 })
    expect(await db.certificate.findMany({ where: { reviewId: paper.reviewId }, select: { code: true, content: true } })).toEqual([{ code: paper.code, content: { year: YEAR, term: 1, reason: 'Lo máy chiếu cả kỳ' } }])

    expect((await put('board', 'member', { praised: false, updatedAt: reworded.json().updatedAt })).json()).toMatchObject({ praised: false, certified: false })
    expect((await call('member', 'GET', mine)).statusCode).toBe(404)
    expect((await verify()).json()).toMatchObject({ valid: false })
    expect((await issue()).json()).toEqual({ count: 0 })
  })

  it('chốt một lần; sau đó quản lý ban không sửa được, Ban Chủ nhiệm sửa có nhật ký', async () => {
    const before = (await call('board', 'GET', report(1))).json().report.updatedAt
    expect((await call('board', 'POST', `${reviews(1)}/finalize`)).statusCode).toBe(200)
    expect((await call('board', 'POST', `${reviews(1)}/finalize`)).statusCode).toBe(409)
    expect((await call('board', 'GET', report(1))).json().report.updatedAt).toBe(before)

    expect(await list('manager')).toMatchObject({ canEdit: false, canFinalize: false })
    const { updatedAt } = (await list('board')).items.find((item) => item.id === users.member.id)!.review!
    expect((await put('manager', 'member', { level: 'LOW', updatedAt })).statusCode).toBe(409)
    expect((await call('manager', 'POST', `${reviews(1)}/fill`, {})).statusCode).toBe(409)
    expect((await put('board', 'member', { level: 'LOW', updatedAt })).statusCode).toBe(200)
    const logs = await db.auditLog.findMany({ where: { actorId: users.board.id, action: 'year.update', targetId: String(YEAR) }, select: { metadata: true } })
    const changes = logs.map(({ metadata }) => metadata as { change: string })
    expect(changes).toEqual(expect.arrayContaining([expect.objectContaining({ change: 'finalizeReviews', term: 1 }), { change: 'reviewAfterFinalize', term: 1, userId: users.member.id }]))
  })

  it('chốt đánh giá lúc báo cáo còn trống: người đang mở Sơ kết vẫn lưu được phần đang gõ', async () => {
    expect((await call('board', 'GET', report(2))).json().report.updatedAt).toBeNull()
    expect((await call('board', 'POST', `${reviews(2)}/finalize`)).statusCode).toBe(200)
    expect((await call('board', 'PATCH', report(2), { strengths: 'Đang gõ dở', updatedAt: null })).statusCode).toBe(200)
    // Đã có người viết thì bản trống là bản cũ.
    expect((await call('board', 'PATCH', report(2), { strengths: 'Ghi đè', updatedAt: null })).statusCode).toBe(409)
  })

  it('năm đang chạy lấy thành viên hiện tại; bạn tạm nghỉ thì để kỳ sau', async () => {
    const { year, term, items } = (await call('manager', 'GET', reviews('current', 'current'))).json() as { year: number; term: number; items: Item[] }
    expect(items.find((item) => item.id === users.paused.id)).toMatchObject({ paused: true })
    expect(items.find((item) => item.id === users.member.id)).toMatchObject({ paused: false })
    const response = await call('manager', 'PUT', `${reviews(term, year)}/${users.paused.id}`, { level: 'STEADY', updatedAt: null })
    expect(response.statusCode).toBe(409)
  })

  it('bạn vào CLB sau khi kỳ đó kết thúc thì không nằm trong danh sách, cũng không bị đặt Đều đặn', async () => {
    const { startYear } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
    await db.user.update({ where: { id: users.member.id }, data: { joinedAt: new Date(`${startYear + 1}-10-03T00:00:00Z`) } })
    const { items } = await list('manager', 1, startYear)
    expect(items.map((item) => item.id)).toContain(users.paused.id)
    expect(items.map((item) => item.id)).not.toContain(users.member.id)
    expect((await call('manager', 'POST', `${reviews(1, startYear)}/fill`, {})).statusCode).toBe(200)
    expect((await db.memberReview.findMany({ where: { year: startYear, user: { departmentId: departments[0]! } }, select: { userId: true } })).map(({ userId }) => userId)).not.toContain(users.member.id)
    await db.memberReview.deleteMany({ where: { reviewerId: users.manager.id, year: startYear } })
    await db.user.update({ where: { id: users.member.id }, data: { joinedAt: null } })
  })

  it('năm đã chốt và học kỳ chưa mở thì không chọn được', async () => {
    expect(await list('board', 1, LOCKED)).toMatchObject({ canEdit: false, canFinalize: false })
    expect((await call('board', 'PUT', `${reviews(1, LOCKED)}/${users.member.id}`, { level: 'LOW', updatedAt: null })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${reviews(1, LOCKED)}/certificates`)).statusCode).toBe(409)
    expect((await call('board', 'GET', reviews(2, LOCKED))).statusCode).toBe(409)
  })
})
