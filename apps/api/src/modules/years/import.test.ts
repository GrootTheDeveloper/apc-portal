import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'

// Các năm xa trong quá khứ để không đụng dữ liệu của tệp test khác.
const FILE = 2003
const MANUAL = 2004
const RECORDED = 2005
const YEARS = [FILE, MANUAL, RECORDED]
const app = buildApp(loadConfig({ NODE_ENV: 'test' }))
const people = testPeople(app)
const { call } = people
const HEAD = 'Loại,Tên,Vai trò,Ban,Ngày,Số người tới'
const TEXT = [HEAD, 'Thành viên,Nguyễn Văn A,Chủ nhiệm,,,', 'Thành viên,Trần Thị B,,,,', `Buổi,Ngày hội CLB,,,15/11/${FILE},40`, `Buổi,Olympic Tin lần 1,,,03/${FILE + 1},`, `Buổi,Buổi đầu tiên,,,${FILE},`].join('\n')

const validate = (body: object) => call('board', 'POST', '/admin/years/import/validate', body)
const commit = (body: object) => call('board', 'POST', '/admin/years/import/commit', body)
type View = { rows: Record<string, string>[]; errors: { row: number; column: string; message: string }[] }
const saved = (year: number) =>
  db.clubYear.findUnique({ where: { startYear: year }, select: { status: true, isManual: true, lockedAt: true, manualStats: true, officers: { select: { position: true, fullName: true } }, programs: { select: { title: true, status: true, dateLabel: true, attendeeText: true, month: true }, orderBy: { month: 'asc' } } } })

async function clean() {
  await db.yearProgram.deleteMany({ where: { year: { in: YEARS } } })
  await db.clubYearOfficer.deleteMany({ where: { year: { in: YEARS } } })
  await db.clubYear.deleteMany({ where: { startYear: { in: YEARS } } })
}

beforeAll(async () => {
  await clean()
  await people.add('board', 'BOARD')
  await people.add('manager', 'DEPARTMENT_MANAGER')
  await app.ready()
})
afterAll(async () => {
  await app.close()
  await clean()
  await people.remove()
})

describe('nhập năm cũ', () => {
  it('chưa đăng nhập 401, quản lý ban 403', async () => {
    for (const [method, url] of [['GET', '/admin/years/import/template'], ['POST', '/admin/years/import/validate'], ['POST', '/admin/years/import/commit']] as const) {
      expect((await call(null, method, url, method === 'POST' ? {} : undefined)).statusCode, url).toBe(401)
      expect((await call('manager', method, url, method === 'POST' ? {} : undefined)).statusCode, url).toBe(403)
    }
  })

  it('tệp mẫu đọc lại được đúng năm trong mẫu', async () => {
    const template = await call('board', 'GET', '/admin/years/import/template')
    expect(template.headers['content-type']).toContain('text/csv')
    const view = (await validate({ year: FILE, text: template.body })).json() as View
    expect(view.rows).toHaveLength(5)
    // Ngày trong mẫu thuộc năm khác, còn lại đều đọc được.
    expect(view.errors.every((error) => error.column === 'date' || error.column === 'department')).toBe(true)
  })

  it('xem trước chỉ ra đúng dòng và cột sai, chưa ghi gì', async () => {
    const view = (await validate({ year: FILE, text: `${HEAD}\nBuổi,Ngày hội,,,31/02/${FILE + 1},\nBuổi,Ngoài năm,,,10/${FILE + 1},\nThành viên,Lê C,Phó Chủ nhiệm,,,\nKhác,X,,,,` })).json() as View
    expect(view.errors.map(({ row, column }) => [row, column])).toEqual([[0, 'date'], [1, 'date'], [2, 'role'], [3, 'type']])
    expect(view.errors[0]!.message).toContain('không có trong lịch')
    expect(await saved(FILE)).toBeNull()
  })

  it('tháng do Excel tự đổi lúc lưu tệp mẫu vẫn đọc được', async () => {
    const response = await call('board', 'POST', '/admin/years/import/validate', { year: 2024, text: 'Loại,Tên,Ngày\nBuổi,Buổi một,Mar-25\nBuổi,Buổi hai,Thg10-24\nBuổi,Buổi ba,Abc-25\n' })
    expect(response.json().errors).toMatchObject([{ row: 2, column: 'date' }])
  })

  it('còn một dòng sai thì không ghi dòng nào', async () => {
    const { rows } = (await validate({ year: FILE, text: TEXT })).json() as View
    const response = await commit({ year: FILE, rows: [...rows, { ...rows[3], date: 'hôm qua' }] })
    expect(response.statusCode).toBe(422)
    expect(await saved(FILE)).toBeNull()
  })

  it('nhập hai lần không nhân đôi; năm thành đã khép và chỉ để xem', async () => {
    const { rows, errors } = (await validate({ year: FILE, text: TEXT })).json() as View
    expect(errors).toEqual([])
    for (let turn = 0; turn < 2; turn++) {
      const response = await commit({ year: FILE, rows })
      expect(response.statusCode, response.body).toBe(200)
      const row = await saved(FILE)
      expect(row).toMatchObject({ status: 'CLOSED', isManual: true, manualStats: { members: '2', visits: '40' }, officers: [{ position: 'CHAIR', fullName: 'Nguyễn Văn A' }] })
      expect(row!.lockedAt).not.toBeNull()
      expect(row!.programs.map(({ title, dateLabel }) => [title, dateLabel])).toEqual([['Buổi đầu tiên', String(FILE)], ['Ngày hội CLB', `15/11/${FILE}`], ['Olympic Tin lần 1', `03/${FILE + 1}`]])
    }
    // Tên bạn không giữ chức danh không được lưu ở đâu cả.
    expect(await db.clubYearOfficer.count({ where: { year: FILE, fullName: 'Trần Thị B' } })).toBe(0)
  })

  it('nhập tay: ô trống được bỏ qua, nhập lại là sửa và bổ sung', async () => {
    expect((await commit({ year: MANUAL, manual: { chair: ' ' } })).statusCode).toBe(422)
    expect((await commit({ year: MANUAL, manual: { chair: 'Nguyễn Văn A', visits: 'hơn 500' } })).statusCode).toBe(200)
    expect((await commit({ year: MANUAL, manual: { chair: 'Nguyễn Văn An', viceStanding: 'Trần B', members: '17' } })).statusCode).toBe(200)
    const row = await saved(MANUAL)
    expect(row!.manualStats).toEqual({ visits: 'hơn 500', members: '17' })
    expect(row!.officers.map(({ fullName }) => fullName).sort()).toEqual(['Nguyễn Văn An', 'Trần B'])
  })

  it('năm chưa qua và năm đã ghi trên web thì 409', async () => {
    expect((await commit({ year: 2098, manual: { chair: 'A' } })).statusCode).toBe(409)
    await db.clubYear.create({ data: { startYear: RECORDED, status: 'CLOSED', finalStats: { members: 5 } } })
    expect((await commit({ year: RECORDED, manual: { chair: 'A' } })).statusCode).toBe(409)
    expect((await validate({ year: RECORDED, text: TEXT })).statusCode).toBe(409)
  })
})
