import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

const config = loadConfig({ NODE_ENV: 'test' })
const { storage, objects } = createMemoryStorage()
const app = buildApp(config, { storage })
const tag = randomUUID().slice(0, 8)
const users = {} as Record<'board' | 'manager', AuthUser>
let boardId = ''
let departmentId = ''
let archivedDepartmentId = ''

async function createUser(username: string, role?: 'BOARD' | 'DEPARTMENT_MANAGER') {
  const user = await db.user.create({
    data: {
      username: `${username}-${tag}`,
      email: `${username}-${tag}@test.local`,
      fullName: `D5 ${username}`,
      passwordHash: 'not-used',
      status: 'ACTIVE',
      mustChangePassword: false,
      departmentId: role === 'DEPARTMENT_MANAGER' ? departmentId : null,
    },
  })
  const key = role === 'BOARD' ? 'board' : 'manager'
  users[key] = {
    id: user.id,
    departmentId: role === 'DEPARTMENT_MANAGER' ? departmentId : null,
    roles: role ? [{ role, departmentId: role === 'DEPARTMENT_MANAGER' ? departmentId : null }] : [],
  }
  return user
}

app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as 'board' | 'manager' | undefined
  request.user = key ? users[key] ?? null : null
})

const post = (url: string, user: 'board' | 'manager' | null, payload: object = {}) =>
  app.inject({ method: 'POST', url, headers: { origin: config.WEB_URL, ...(user ? { 'x-test-user': user } : {}) }, payload })
const validate = (payload: object, user: 'board' | 'manager' | null = 'board') => post('/admin/members/import/validate', user, payload)
const commit = (payload: object, user: 'board' | 'manager' | null = 'board') => post('/admin/members/import/commit', user, payload)

const HEADER = ['Họ và tên', 'MSSV', 'Lớp', 'Khóa', 'Khoa', 'Ngành', 'Số Zalo', 'Email', 'Ban']
const row = (n: string, changes: Record<string, string> = {}) => ({
  fullName: `Tô Gia ${n}`,
  studentId: `D5${n}-${tag}`.toUpperCase(),
  className: 'SE26C',
  cohort: 'Khóa 5',
  faculty: 'Công nghệ',
  major: 'Kỹ thuật phần mềm',
  phoneNumber: '0900000180',
  email: `d5-${n.toLowerCase()}-${tag}@example.com`,
  department: `D5 Active ${tag}`,
  ...changes,
})

beforeAll(async () => {
  await app.ready()
  const active = await db.department.create({ data: { name: `D5 Active ${tag}`, code: `d5-${tag}` } })
  const archived = await db.department.create({ data: { name: `D5 Archived ${tag}`, code: `d5-old-${tag}`, status: 'ARCHIVED' } })
  departmentId = active.id
  archivedDepartmentId = archived.id
  const board = await createUser('d5-board', 'BOARD')
  await createUser('d5-manager', 'DEPARTMENT_MANAGER')
  boardId = board.id
})

afterAll(async () => {
  const users = await db.user.findMany({ where: { OR: [{ username: { endsWith: `-${tag}` } }, { email: { endsWith: `-${tag}@example.com` } }] }, select: { id: true } })
  const ids = users.map(({ id }) => id)
  const exports = await db.exportFile.findMany({ where: { createdById: { in: ids } }, select: { id: true, storageKey: true } })
  for (const file of exports) objects.delete(file.storageKey)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: [...ids, ...exports.map(({ id }) => id)] } }] } })
  await db.exportFile.deleteMany({ where: { id: { in: exports.map(({ id }) => id) } } })
  await db.userRole.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { id: { in: [departmentId, archivedDepartmentId] } } })
  await app.close()
})

describe('nhập nhiều thành viên', () => {
  it('tệp mẫu có tên cột tiếng Việt, đọc lại được; người không có quyền bị từ chối', async () => {
    const template = (user: string) => app.inject({ method: 'GET', url: '/admin/members/import/template', headers: { 'x-test-user': user } })
    const allowed = await template('board')
    expect(allowed.statusCode).toBe(200)
    expect(allowed.headers['content-type']).toContain('text/csv')
    expect(allowed.body).toContain(HEADER.join(','))
    const read = await validate({ text: allowed.body })
    expect(read.json()).toMatchObject({ rows: [{ fullName: 'Nguyễn Văn A', studentId: '20260001', phoneNumber: '0900000001' }] })
    expect((await template('manager')).statusCode).toBe(403)
  })

  it('đọc bảng dán từ Excel và CSV dấu chấm phẩy, cột đổi chỗ, tên ban viết tắt; chưa ghi gì', async () => {
    const pasted = await validate({ text: `Ban\tEmail\tHọ tên\tMã số sinh viên\tLớp\tSĐT\r\nd5 active ${tag}\td5-dan-${tag}@example.com\tMạc Thu Trang\tDAN-${tag}\tKT26B\t900000181\r\n\t\t\t\t\t\r\n` })
    expect(pasted.statusCode).toBe(200)
    expect(pasted.json()).toEqual({
      errors: [],
      ignored: [],
      rows: [expect.objectContaining({ fullName: 'Mạc Thu Trang', department: `D5 Active ${tag}`, className: 'KT26B', cohort: '' })],
    })
    const semicolon = await validate({ text: `﻿Họ và tên;MSSV;Lớp;Ngành;Email;Ban\nHứa Bảo Châu;CHAU-${tag};SE26A;Kinh tế, quản trị;d5-chau-${tag}@example.com;d5-${tag}\n` })
    expect(semicolon.json()).toMatchObject({ errors: [], rows: [{ major: 'Kinh tế, quản trị', department: `D5 Active ${tag}` }] })
    expect(await db.user.count({ where: { email: { endsWith: `-${tag}@example.com` } } })).toBe(0)

    expect((await validate({ rows: [row('A')] }, 'manager')).statusCode).toBe(403)
    expect((await validate({ rows: [row('A')] }, null)).statusCode).toBe(401)
  })

  it('cột có dữ liệu mà không nhận ra tên thì nói rõ là bỏ qua, cột số thứ tự thì thôi', async () => {
    const read = await validate({ text: `STT\tHọ và tên\tMSSV\tLớp\tĐiện thoại\tFacebook\tGhi chú\tEmail\tBan\n1\tĐỗ Gia Bảo\tBAO-${tag}\tSE26A\t0900000183\tfb.com/bao\t\td5-bao-${tag}@example.com\td5-${tag}\n` })
    expect(read.json()).toMatchObject({ errors: [], ignored: ['Facebook'], rows: [{ phoneNumber: '0900000183' }] })
  })

  it('thiếu cột, quá 500 dòng hoặc bảng trống thì báo rõ (422)', async () => {
    const wrong = await validate({ text: 'name,username\r\nA,b\r\n' })
    expect(wrong.statusCode).toBe(422)
    expect(wrong.json().issues[0].message).toContain('thiếu cột Họ và tên, MSSV, Lớp, Email, Ban')
    expect((await validate({ rows: Array.from({ length: 501 }, () => row('A')) })).statusCode).toBe(422)
    expect((await validate({ text: HEADER.join(',') })).statusCode).toBe(422)
    expect((await validate({})).statusCode).toBe(422)
  })

  it('chỉ đúng dòng, đúng ô sai: thiếu lớp, MSSV ngắn, số Zalo sai, trùng trong bảng, trùng trong CLB, ban không dùng được', async () => {
    const response = await validate({
      rows: [
        row('A'),
        row('B', { className: '', studentId: '12', phoneNumber: '0900' }),
        row('C', { email: row('A').email.toUpperCase() }),
        row('D', { email: `d5-board-${tag}@test.local` }),
        row('E', { department: `D5 Archived ${tag}` }),
        row('F', { department: 'Ban Lạ' }),
      ],
    })
    expect(response.json().errors).toEqual([
      { row: 1, column: 'studentId', message: 'MSSV cần ít nhất 4 ký tự.' },
      { row: 1, column: 'className', message: 'Lớp còn trống.' },
      { row: 1, column: 'phoneNumber', message: 'Số Zalo cần đủ 10 số, bắt đầu bằng 0.' },
      { row: 2, column: 'email', message: 'Email trùng với dòng 1.' },
      { row: 3, column: 'email', message: 'Email này đã có trong CLB.' },
      { row: 4, column: 'department', message: `D5 Archived ${tag} đã lưu trữ.` },
      { row: 5, column: 'department', message: 'Chưa có ban tên “Ban Lạ”.' },
    ])
  })

  it('nhập cả danh sách: mật khẩu tạm trả đúng một lần, gửi lại không tạo thêm, nhật ký không có dữ liệu cá nhân', async () => {
    // Hai bạn trùng tên: tên đăng nhập tự thêm số.
    const rows = [row('Huy', { phoneNumber: '900000182' }), row('Huy2', { fullName: 'Tô Gia Huy', phoneNumber: '' })]
    const imported = await commit({ rows })
    expect(imported.statusCode).toBe(201)
    const { items } = imported.json()
    expect(items).toMatchObject([
      { fullName: 'Tô Gia Huy', department: `D5 Active ${tag}`, phoneNumber: '0900000182', temporaryPassword: expect.stringMatching(/^\w{5}(-\w{5}){3}$/) },
      { fullName: 'Tô Gia Huy', phoneNumber: null },
    ])
    const [first, second] = await Promise.all(items.map(({ id }: { id: string }) => db.user.findUniqueOrThrow({ where: { id } })))
    expect(first).toMatchObject({ status: 'PENDING_ACTIVATION', mustChangePassword: true, studentId: rows[0]!.studentId, className: 'SE26C', cohort: 'Khóa 5', faculty: 'Công nghệ', major: 'Kỹ thuật phần mềm', departmentId })
    expect(first.username).toMatch(/^to\.gia\.huy\d*$/)
    expect(second.username).not.toBe(first.username)
    expect(await db.userRole.count({ where: { userId: first.id } })).toBe(0)

    const replay = await commit({ rows })
    expect(replay.json()).toEqual({ alreadyImported: true, items: [] })
    const logs = await db.auditLog.findMany({ where: { actorId: boardId } })
    expect(logs.find((log) => log.action === 'member.import')?.metadata).toMatchObject({ rowCount: 2, fileHash: expect.stringMatching(/^[a-f0-9]{64}$/) })
    for (const secret of [items[0].temporaryPassword, rows[0]!.email, rows[0]!.studentId]) expect(JSON.stringify(logs)).not.toContain(secret)

    expect((await commit({ rows: [row('X')] }, 'manager')).statusCode).toBe(403)
  })

  it('còn một dòng sai thì không ai được tạo (422)', async () => {
    const rows = [row('Dung'), row('Sai', { className: '' })]
    const response = await commit({ rows })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues).toMatchObject([{ path: ['rows', 1, 'className'], message: 'Lớp còn trống.' }])
    expect(await db.user.count({ where: { email: rows[0]!.email } })).toBe(0)
  })
})

describe('tải danh sách', () => {
  const download = async (payload: object = {}) => {
    const created = await post('/admin/members/export', 'board', payload)
    expect(created.statusCode).toBe(201)
    const file = await db.exportFile.findUniqueOrThrow({ where: { id: created.json().id } })
    return { ...created.json(), text: objects.get(file.storageKey)!.toString('utf8') as string }
  }

  it('tải theo bộ lọc hoặc đúng những bạn đang chọn; danh sách gửi trường chỉ có bốn cột', async () => {
    await db.user.update({ where: { id: users.manager.id }, data: { studentId: `QL-${tag}`, className: 'SE24A' } })
    const full = await download({ departmentId })
    expect(full.text).toContain(HEADER.join(','))
    // Tệp tải về nhập lại được ngay, kể cả số Zalo đã thêm dấu để Excel giữ số 0.
    const again = await validate({ text: full.text })
    expect(again.json().rows.filter((item: { phoneNumber: string }) => item.phoneNumber)).toContainEqual(expect.objectContaining({ phoneNumber: '0900000182' }))
    const audit = await db.auditLog.findFirstOrThrow({ where: { targetType: 'EXPORT_FILE', targetId: full.id, action: 'member.export' } })
    expect(audit).toMatchObject({ actorId: boardId, metadata: { kind: 'member', rowCount: await db.user.count({ where: { departmentId } }) } })

    const school = await download({ ids: [users.manager.id], format: 'school' })
    expect(school.filename).toMatch(/^danh-sach-gui-truong-/)
    expect(school.text.replace('﻿', '').trim().split('\r\n')).toEqual(['Họ và tên,MSSV,Lớp,Email', `D5 d5-manager,QL-${tag},SE24A,d5-manager-${tag}@test.local`])
  })

  it('người đã rời: tệp chỉ có email liên hệ, không có email đăng nhập', async () => {
    const left = await db.user.create({
      data: { username: `da-roi-${tag}`, email: `da-roi-${tag}@test.local`, contactEmail: `lien-he-${tag}@test.local`, fullName: 'D5 đã rời', passwordHash: 'not-used', status: 'INACTIVE', memberStatus: 'LEFT' },
    })
    const { text } = await download({ ids: [left.id], status: 'LEFT' })
    expect(text).toContain(`lien-he-${tag}@test.local`)
    expect(text).not.toContain(left.email)
  })

  it('lọc sai kiểu thì 422; quản lý ban bị từ chối', async () => {
    expect((await post('/admin/members/export', 'board', { status: 'SAI' })).statusCode).toBe(422)
    expect((await post('/admin/members/export', 'manager')).statusCode).toBe(403)
  })
})
