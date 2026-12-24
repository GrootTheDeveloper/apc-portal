import { stringify } from 'csv-stringify/sync'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { OfficerPosition, Prisma } from '../../db/generated/client.js'
import { schoolYearRange } from '../../lib/clubYear.js'
import { csvError, readCsv } from '../../lib/csv.js'
import { conflict } from '../../lib/errors.js'
import { slugify } from '../../lib/ids.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { departmentKey } from '../members/import.js'
import { type Client, currentYear } from './clubYears.js'
import type { StatKey } from './stats.js'

// Nhập năm cũ từ tệp CSV hoặc gõ tay. Người của năm cũ chỉ lưu tên khi từng giữ chức danh; các bạn còn lại chỉ tính vào số
// thành viên, vì họ chưa từng đồng ý để tụi mình lưu tên.

const MAX_ROWS = 500
const COLUMNS = { type: 'Loại', name: 'Tên', role: 'Vai trò', department: 'Ban', date: 'Ngày', attendees: 'Số người tới' } as const
type Column = keyof typeof COLUMNS
const COLUMN_KEYS = Object.keys(COLUMNS) as Column[]
const REQUIRED: Column[] = ['type', 'name']

const cell = z.string().trim().max(200).default('')
const rowsSchema = z
  .array(z.object({ type: cell, name: cell, role: cell, department: cell, date: cell, attendees: cell }))
  .min(1, 'Bảng này chưa có dòng nào.')
  .max(MAX_ROWS, `Mỗi lần nhập tối đa ${MAX_ROWS} dòng.`)
type Row = z.infer<typeof rowsSchema>[number]

const yearField = z.number().int().min(2000).max(2099)
const optional = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null)
const manualSchema = z
  .strictObject({ chair: optional(120), viceStanding: optional(120), viceAcademic: optional(120), members: optional(40), visits: optional(40) })
  .refine((input) => Object.values(input).some(Boolean), { path: ['chair'], message: 'Bạn điền ít nhất một mục nhé.' })
const validateSchema = z.object({ year: yearField, rows: rowsSchema.optional(), text: z.string().max(500_000, 'Bảng này dài quá, bạn chia ra nhập vài lần giúp nhé.').default('') })
const commitSchema = z.union([z.strictObject({ year: yearField, manual: manualSchema }), z.strictObject({ year: yearField, rows: rowsSchema })])

const POSITIONS: Record<string, OfficerPosition> = {
  'chu-nhiem': 'CHAIR',
  'pho-chu-nhiem-thuong-truc': 'VICE_STANDING',
  'pho-chu-nhiem-chuyen-mon': 'VICE_ACADEMIC',
  'truong-ban': 'DEPARTMENT_HEAD',
}

export function yearCsvTemplate() {
  const examples = [
    ['Thành viên', 'Nguyễn Văn A', 'Chủ nhiệm', '', '', ''],
    ['Thành viên', 'Trần Thị B', 'Trưởng ban', 'Truyền thông', '', ''],
    ['Thành viên', 'Lê Văn C', 'Thành viên', '', '', ''],
    ['Buổi', 'Ngày hội CLB', '', '', '15/11/2024', '40'],
    ['Buổi', 'Ôn Olympic Tin', '', '', '03/2025', ''],
  ]
  return Buffer.from(`\uFEFF${stringify([Object.values(COLUMNS), ...examples], { record_delimiter: 'windows' })}`, 'utf8')
}

function readTable(text: string): Row[] {
  const [head = [], ...body] = readCsv(text)
  const columns = head.map((name) => COLUMN_KEYS.find((column) => slugify(COLUMNS[column]) === slugify(name)))
  const missing = REQUIRED.filter((column) => !columns.includes(column)).map((column) => COLUMNS[column])
  if (missing.length > 0) throw csvError(`Dòng đầu cần có tên cột. Bảng này còn thiếu cột ${missing.join(', ')}. Bạn xem tệp mẫu giúp tụi mình nhé.`)
  return rowsSchema.parse(body.map((record) => Object.fromEntries(columns.flatMap((column, index) => (column ? [[column, record[index] ?? '']] : [])))))
}

const EXCEL_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Mở tệp mẫu bằng Excel rồi lưu lại thì "03/2025" thành "Mar-25", máy tiếng Việt là "Thg3-25". */
function fromExcel(text: string) {
  const [, number, name = '', year] = /^(?:thg\s?(\d{1,2})|([a-z]{3}))-(\d{2})$/i.exec(text) ?? []
  const month = Number(number) || EXCEL_MONTHS.indexOf(name.toLowerCase()) + 1
  return month ? `${month}/20${year}` : text
}

/** Ngày của năm cũ: đủ ngày, chỉ tháng hoặc chỉ năm đều được. Trả tháng để xếp và chữ để hiện. */
function readDate(text: string, year: number): { month: Date; label: string } | { error: string } {
  const raw = fromExcel(text)
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw)
  const parts = iso ? [iso[3], iso[2], iso[1]] : raw.split('/')
  if (!iso && !/^(\d{1,2}\/){0,2}\d{4}$/.test(raw)) return { error: 'Tụi mình chưa đọc được ngày này. Bạn ghi như 15/11/2024, 11/2024 hoặc 2024 nhé.' }
  const [y, m, d] = parts.map(Number).reverse() as [number, number | undefined, number | undefined]
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
  if (m !== undefined && (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== (d ?? 1))) return { error: `Ngày ${raw} không có trong lịch. Bạn sửa lại ngày hoặc xóa dòng này nhé.` }
  // Chỉ nhớ năm: xếp vào tháng đầu tiên của năm đó còn nằm trong năm học.
  const month = m === undefined ? new Date(Date.UTC(y, y === year ? 8 : 0, 1)) : new Date(Date.UTC(y, m - 1, 1))
  const { from, to } = schoolYearRange(year)
  if (month.getTime() < from.getTime() || month.getTime() >= to.getTime()) return { error: `Ngày này nằm ngoài năm học ${year}-${year + 1} (từ tháng 9 tới tháng 8). Bạn sửa lại ngày hoặc xóa dòng này nhé.` }
  const pad = (value: number) => String(value).padStart(2, '0')
  return { month, label: [d, m].flatMap((value) => (value === undefined ? [] : [pad(value)])).concat(String(y)).join('/') }
}

type RowError = { row: number; column: Column; message: string }
type Officer = { position: OfficerPosition; departmentId: string | null; fullName: string }
type Program = { title: string; month: Date; dateLabel: string; attendeeText: string | null }

/** Kiểm từng dòng, chưa ghi gì. `row` đếm từ 0, không kể dòng tên cột. */
async function readRows(client: Client, year: number, rows: Row[]) {
  const departments = await client.department.findMany({ select: { id: true, name: true, code: true } })
  const errors: RowError[] = []
  const officers: Officer[] = []
  const programs: Program[] = []
  const seats = new Map<string, number>()
  const known = new Map<string, number>()
  let members = 0
  rows.forEach((row, index) => {
    const add = (column: Column, message: string) => void errors.push({ row: index, column, message })
    const type = slugify(row.type)
    if (type !== 'thanh-vien' && type !== 'buoi') return add('type', 'Cột Loại chỉ nhận “Thành viên” hoặc “Buổi”. Bạn sửa lại hoặc xóa dòng này nhé.')
    if (!row.name) return add('name', type === 'buoi' ? 'Buổi này chưa có tên.' : 'Dòng này chưa có họ tên.')
    const repeat = (key: string) => {
      const first = known.get(key)
      if (first === undefined) known.set(key, index)
      return first
    }

    if (type === 'thanh-vien') {
      members++
      const title = slugify(row.role)
      if (title === 'pho-chu-nhiem') return add('role', 'Bạn ghi rõ giúp tụi mình là Phó Chủ nhiệm thường trực hay Phó Chủ nhiệm chuyên môn nhé.')
      const position = POSITIONS[title]
      if (!position) return
      const key = departmentKey(row.department)
      const department = position === 'DEPARTMENT_HEAD' && row.department ? departments.find((item) => [item.name, item.code].some((name) => departmentKey(name) === key)) : undefined
      if (position === 'DEPARTMENT_HEAD' && row.department && !department) return add('department', `Chưa có ban tên “${row.department}”. Bạn sửa lại, hoặc để trống ô này cũng được.`)
      const seat = position === 'DEPARTMENT_HEAD' && !department ? `${position}:${slugify(row.name)}` : `${position}:${department?.id ?? ''}`
      const first = seats.get(seat)
      if (first !== undefined) return add('role', `Dòng ${first + 1} cũng ghi chức danh này. Mỗi chức danh tụi mình chỉ lưu một bạn.`)
      seats.set(seat, index)
      officers.push({ position, departmentId: department?.id ?? null, fullName: row.name })
      return
    }

    if (!row.date) return add('date', 'Buổi này chưa có ngày. Chỉ nhớ tháng hoặc năm cũng được nhé.')
    const date = readDate(row.date, year)
    if ('error' in date) return add('date', date.error)
    const first = repeat(programKey(row.name, date.month))
    if (first !== undefined) return add('name', `Buổi này trùng với dòng ${first + 1}.`)
    programs.push({ title: row.name, month: date.month, dateLabel: date.label, attendeeText: row.attendees || null })
  })
  return { errors, officers, programs, members }
}

const programKey = (title: string, month: Date) => `${slugify(title)}:${month.toISOString().slice(0, 7)}`

const RECORDED = 'Năm học này đã được ghi ngay trên web nên không cần nhập lại đâu.'

/** Chỉ nhập được năm đã qua: năm chưa có gì, hoặc năm từng nhập tay (kể cả đã khóa, vì nhập thêm là bổ sung). */
async function assertImportable(client: Client, year: number) {
  if (year >= (await currentYear(client))) throw conflict('Năm học này chưa qua nên chưa nhập được. Bạn chọn một năm cũ hơn nhé.')
  const row = await client.clubYear.findUnique({
    where: { startYear: year },
    select: { isManual: true, finalStats: true, manualStats: true, _count: { select: { programs: true, officers: true, members: true, reports: true } } },
  })
  if (row && !row.isManual && (row.finalStats || row.manualStats || Object.values(row._count).some(Boolean))) throw conflict(RECORDED)
}

/** Bước xem trước: đọc bảng (`text`) hoặc kiểm lại các dòng vừa sửa (`rows`). */
export async function inspectYearImport(input: unknown) {
  const body = validateSchema.parse(input ?? {})
  await assertImportable(db, body.year)
  const rows = body.rows ?? readTable(body.text)
  const { errors } = await readRows(db, body.year, rows)
  return { rows, errors }
}

/** Nhập lại thì số không nhỏ đi và không cộng dồn; chữ đã gõ như "hơn 500" được giữ nguyên. */
function keepLarger(saved: unknown, counted: number): string | undefined {
  if (counted === 0) return undefined
  if (typeof saved !== 'string' && typeof saved !== 'number') return String(counted)
  const old = Number(saved)
  return Number.isNaN(old) || old >= counted ? undefined : String(counted)
}

/** Ghi hết hoặc không ghi gì. Gửi lại cùng một tệp thì không có dòng nào nhân đôi. */
export async function importYear(request: FastifyRequest) {
  const input = commitSchema.parse(request.body)
  const { year } = input
  return db.$transaction(async (tx) => {
    await tx.clubYear.createMany({ data: { startYear: year, status: 'CLOSED', isManual: true }, skipDuplicates: true })
    await tx.$queryRaw`SELECT 1 FROM club_years WHERE "startYear" = ${year} FOR UPDATE`
    await assertImportable(tx, year)

    let officers: Officer[]
    let programs: Program[] = []
    const row = await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: { manualStats: true, closedAt: true } })
    const stats: Partial<Record<StatKey, unknown>> = { ...(row.manualStats as object | null) }
    if ('manual' in input) {
      const { chair, viceStanding, viceAcademic, members, visits } = input.manual
      officers = ([['CHAIR', chair], ['VICE_STANDING', viceStanding], ['VICE_ACADEMIC', viceAcademic]] as const).flatMap(([position, fullName]) => (fullName ? [{ position, departmentId: null, fullName }] : []))
      if (members) stats.members = members
      if (visits) stats.visits = visits
    } else {
      const read = await readRows(tx, year, input.rows)
      if (read.errors.length > 0) throw new z.ZodError(read.errors.map(({ row, column, message }) => ({ code: 'custom', path: ['rows', row, column], message, input: undefined })))
      ;({ officers, programs } = read)
      stats.members = keepLarger(stats.members, read.members) ?? stats.members
    }

    const savedOfficers = await tx.clubYearOfficer.findMany({ where: { year }, select: { id: true, position: true, departmentId: true, fullName: true } })
    for (const officer of officers) {
      // Mỗi chức danh một bạn: nhập lại tên khác là sửa. Trưởng ban không rõ ban thì so bằng tên.
      const old = savedOfficers.find(
        (item) => item.position === officer.position && item.departmentId === officer.departmentId && (officer.position !== 'DEPARTMENT_HEAD' || officer.departmentId !== null || slugify(item.fullName) === slugify(officer.fullName)),
      )
      if (!old) await tx.clubYearOfficer.create({ data: { ...officer, year } })
      else if (old.fullName !== officer.fullName) await tx.clubYearOfficer.update({ where: { id: old.id }, data: { fullName: officer.fullName, userId: null } })
    }

    const savedPrograms = await tx.yearProgram.findMany({ where: { year, kind: 'PROGRAM' }, select: { id: true, title: true, month: true } })
    const fresh: Prisma.YearProgramCreateManyInput[] = []
    for (const program of programs) {
      const old = savedPrograms.find((item) => programKey(item.title, item.month) === programKey(program.title, program.month))
      const { title, month, ...details } = program
      if (old) await tx.yearProgram.update({ where: { id: old.id }, data: { dateLabel: details.dateLabel, ...(details.attendeeText && { attendeeText: details.attendeeText }) } })
      else fresh.push({ title, month, ...details, year, status: 'DONE' })
    }
    await tx.yearProgram.createMany({ data: fresh })
    if (programs.length > 0) {
      const all = await tx.yearProgram.findMany({ where: { year, kind: 'PROGRAM', status: { not: 'CANCELLED' } }, select: { attendeeText: true } })
      const visits = all.reduce((sum, { attendeeText }) => sum + (Number(attendeeText) || 0), 0)
      stats.visits = keepLarger(stats.visits, visits) ?? stats.visits
      if (stats.programs !== undefined) stats.programs = keepLarger(stats.programs, all.length) ?? stats.programs
    }

    const now = new Date()
    await tx.clubYear.update({
      where: { startYear: year },
      data: { isManual: true, status: 'CLOSED', closedAt: row.closedAt ?? now, lockedAt: now, manualStats: JSON.parse(JSON.stringify(stats)) as Prisma.InputJsonObject },
    })
    const count = { officers: officers.length, programs: programs.length }
    await audit(request, { action: AUDIT_ACTIONS.YEAR_IMPORT, targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { manual: 'manual' in input, ...count } }, tx)
    return { year, ...count }
  })
}
