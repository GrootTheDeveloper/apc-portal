import { createHash } from 'node:crypto'

import { parse } from 'csv-parse/sync'
import { stringify } from 'csv-stringify/sync'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import type { Prisma } from '../../db/generated/client.js'
import { db } from '../../db/client.js'
import { slugify } from '../../lib/ids.js'
import { createAccount, newTemporaryPassword } from '../accounts/service.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { memberFields } from './fields.js'
import { membersWhere } from './service.js'

const MAX_ROWS = 500
const MAX_TEXT = 500_000

/** Tên cột trong tệp mẫu và tệp tải về. */
const COLUMNS = {
  fullName: 'Họ và tên',
  studentId: 'MSSV',
  className: 'Lớp',
  cohort: 'Khóa',
  faculty: 'Khoa',
  major: 'Ngành',
  phoneNumber: 'Số Zalo',
  email: 'Email',
  department: 'Ban',
} as const
type Column = keyof typeof COLUMNS
const COLUMN_KEYS = Object.keys(COLUMNS) as Column[]
const REQUIRED: Column[] = ['fullName', 'studentId', 'className', 'email', 'department']
/** Cách ghi khác hay gặp của cùng một cột. */
const ALIASES: Record<string, Column> = {
  'họ tên': 'fullName',
  'mã số sinh viên': 'studentId',
  'mã sinh viên': 'studentId',
  'khoá': 'cohort',
  'zalo': 'phoneNumber',
  'sđt': 'phoneNumber',
  'số điện thoại': 'phoneNumber',
  'ban chuyên môn': 'department',
}

const { fullName, studentId, className, cohort, faculty, major, phoneNumber, email } = memberFields
const rowSchema = z.object({ fullName, studentId, className, cohort, faculty, major, phoneNumber, email, department: z.string().min(1, 'Ban còn trống.') })
const cell = z.string().trim().max(300).default('')
const rawRowSchema = z.object({ fullName: cell, studentId: cell, className: cell, cohort: cell, faculty: cell, major: cell, phoneNumber: cell, email: cell, department: cell })
const rowsSchema = z.array(rawRowSchema).min(1, 'Danh sách chưa có bạn nào.').max(MAX_ROWS, `Mỗi lần nhập tối đa ${MAX_ROWS} bạn.`)
type RawRow = z.infer<typeof rawRowSchema>
type Tx = Pick<Prisma.TransactionClient, 'department' | 'user'>

const textError = (message: string) => new z.ZodError([{ code: 'custom', path: ['text'], message, input: undefined }])

export async function memberCsvTemplate() {
  const department = await db.department.findFirst({ where: { status: 'ACTIVE' }, orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { name: true } })
  const example = ['Nguyễn Văn A', '20260001', 'SE26A', 'Khóa 5', 'Công nghệ', 'Kỹ thuật phần mềm', '0900000001', 'nguyenvana@example.com', department?.name ?? '']
  return Buffer.from(`﻿${stringify([Object.values(COLUMNS), example], { record_delimiter: 'windows' })}`, 'utf8')
}

/** Đọc nội dung tệp CSV hoặc bảng dán từ Excel. Dấu ngăn cột (tab, chấm phẩy, phẩy) đoán theo dòng đầu; cột xếp thứ tự nào cũng được. */
function readTable(text: string): RawRow[] {
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? ''
  const delimiter = ['\t', ';', ','].reduce((best, mark) => (firstLine.split(mark).length > firstLine.split(best).length ? mark : best))
  let records: string[][]
  try {
    records = parse(text, { bom: true, delimiter, skip_empty_lines: true, skip_records_with_empty_values: true, relax_column_count: true, relax_quotes: true, trim: delimiter !== '\t' })
  } catch {
    throw textError('Tụi mình chưa đọc được bảng này. Bạn thử lưu lại tệp ở dạng CSV UTF-8, hoặc dán thẳng từ Excel nhé.')
  }
  const [head = [], ...body] = records
  const columns = head.map((name) => {
    const key = name.normalize('NFC').trim().toLowerCase()
    return COLUMN_KEYS.find((column) => COLUMNS[column].toLowerCase() === key) ?? ALIASES[key]
  })
  const missing = REQUIRED.filter((column) => !columns.includes(column)).map((column) => COLUMNS[column])
  if (missing.length > 0) throw textError(`Dòng đầu cần có tên cột. Bảng này còn thiếu cột ${missing.join(', ')}. Bạn xem tệp mẫu giúp tụi mình nhé.`)
  return rowsSchema.parse(body.map((record) => Object.fromEntries(columns.flatMap((column, index) => (column ? [[column, record[index] ?? '']] : [])))))
}

/** So tên ban không phân biệt hoa thường, dấu và chữ "Ban" đứng đầu. */
const departmentKey = (name: string) => slugify(name).replace(/^ban-/, '')

type RowError = { row: number; column: Column; message: string }

/** Kiểm từng dòng: đúng dạng, trùng trong bảng, trùng với người đã có, ban có thật. `row` đếm từ 0. */
async function checkRows(tx: Tx, rows: RawRow[]) {
  const errors: RowError[] = []
  const members = rows.map((row, index) => {
    const result = rowSchema.safeParse(row)
    if (result.success) return result.data
    for (const column of COLUMN_KEYS) {
      const issue = result.error.issues.find(({ path }) => path[0] === column)
      if (issue) errors.push({ row: index, column, message: issue.message })
    }
    return null
  })
  const clean = (row: number, column: 'email' | 'studentId') => members[row]?.[column] ?? (column === 'email' ? rows[row]!.email.toLowerCase() : rows[row]!.studentId.toUpperCase())
  const values = (column: 'email' | 'studentId') => rows.map((_, index) => clean(index, column)).filter(Boolean)
  const [departments, users] = await Promise.all([
    tx.department.findMany({ select: { id: true, name: true, code: true, status: true } }),
    tx.user.findMany({
      where: { OR: [{ email: { in: values('email') } }, { studentId: { in: values('studentId'), mode: 'insensitive' } }] },
      select: { email: true, studentId: true },
    }),
  ])

  const found = rows.map((row, index) => {
    const add = (column: Column, message: string) => {
      if (!errors.some((error) => error.row === index && error.column === column)) errors.push({ row: index, column, message })
    }
    for (const column of ['email', 'studentId'] as const) {
      const value = clean(index, column)
      if (!value) continue
      const first = rows.findIndex((_, other) => clean(other, column) === value)
      if (first < index) add(column, `${COLUMNS[column]} trùng với dòng ${first + 1}.`)
      if (users.some((user) => user[column]?.toUpperCase() === value.toUpperCase())) add(column, `${COLUMNS[column]} này đã có trong CLB.`)
    }
    if (!row.department) return undefined
    const key = departmentKey(row.department)
    const matches = departments.filter((department) => [department.name, department.code].some((name) => departmentKey(name) === key))
    const department = matches.find(({ status }) => status === 'ACTIVE')
    if (!department) add('department', matches.length > 0 ? `${matches[0]!.name} đã lưu trữ.` : `Chưa có ban tên “${row.department}”.`)
    return department
  })
  errors.sort((a, b) => a.row - b.row || COLUMN_KEYS.indexOf(a.column) - COLUMN_KEYS.indexOf(b.column))
  return { errors, members, departments: found }
}

/** Bước xem trước, chưa ghi gì: đọc bảng (`text`) hoặc kiểm lại các dòng vừa sửa (`rows`). */
export async function inspectMemberImport(input: unknown) {
  const body = z.object({ rows: rowsSchema.optional(), text: z.string().max(MAX_TEXT, 'Bảng này dài quá, bạn chia ra nhập vài lần giúp nhé.').default('') }).parse(input ?? {})
  const rows = body.rows ?? readTable(body.text)
  const { errors, departments } = await checkRows(db, rows)
  return { rows: rows.map((row, index) => ({ ...row, department: departments[index]?.name ?? row.department })), errors }
}

/**
 * Nhập cả danh sách trong một transaction: còn một dòng sai thì không ai được tạo. Mật khẩu tạm chỉ có trong phản hồi này.
 * Gửi lại đúng danh sách vừa nhập thì không tạo thêm và báo `alreadyImported`.
 */
export async function importMembers(request: FastifyRequest, input: unknown) {
  const { rows } = z.object({ rows: rowsSchema }).parse(input)
  const listHash = createHash('sha256').update(JSON.stringify(rows)).digest('hex')
  const batchId = createHash('sha256').update(`${currentUser(request).id}:${listHash}`).digest('hex')
  const prior = await db.auditLog.findFirst({ where: { action: AUDIT_ACTIONS.MEMBER_IMPORT, targetType: 'MEMBER_IMPORT_BATCH', targetId: batchId }, select: { id: true } })
  if (prior) return { alreadyImported: true, items: [] }

  const { errors, members, departments } = await checkRows(db, rows)
  if (errors.length > 0) throw new z.ZodError(errors.map(({ row, column, message }) => ({ code: 'custom', path: ['rows', row, column], message, input: undefined })))

  const now = new Date()
  const passwords = await Promise.all(rows.map(() => newTemporaryPassword(now)))
  const items = await db.$transaction(
    async (tx) => {
      const created = []
      for (const [index, member] of members.entries()) {
        const { department: _name, ...data } = member!
        const department = departments[index]!
        const { user, temporaryPassword } = await createAccount(tx, request, { ...data, departmentId: department.id }, now, passwords[index])
        created.push({ id: user.id, fullName: data.fullName, email: data.email, phoneNumber: data.phoneNumber ?? null, department: department.name, temporaryPassword })
      }
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.MEMBER_IMPORT,
          targetType: 'MEMBER_IMPORT_BATCH',
          targetId: batchId,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { batchId, fileHash: listHash, rowCount: rows.length },
        },
        tx,
      )
      return created
    },
    { timeout: 60_000 }, // 500 bạn, mỗi bạn vài lệnh, lâu hơn 5 giây mặc định
  )
  return { alreadyImported: false, items }
}

const exportOptions = z.object({
  /** chỉ những bạn này; không gửi thì theo bộ lọc */
  ids: z.array(z.string()).min(1).max(MAX_ROWS).optional(),
  /** `school`: danh sách gửi trường, chỉ gồm họ tên, MSSV, lớp, email */
  format: z.enum(['full', 'school']).default('full'),
})

/** Xuất CSV đúng những người đang chọn, hoặc đang lọc trên màn; không gửi gì thì xuất cả CLB. */
export async function exportMembers(request: FastifyRequest, input: unknown, context: ExportsContext) {
  const { ids, format } = exportOptions.parse(input ?? {})
  const where = await membersWhere(currentUser(request), input)
  const users = await db.user.findMany({
    where: ids ? { AND: [where, { id: { in: ids } }] } : where,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { fullName: true, studentId: true, className: true, cohort: true, faculty: true, major: true, phoneNumber: true, email: true, department: { select: { name: true } } },
  })
  const columns = format === 'school' ? (['fullName', 'studentId', 'className', 'email'] as const) : COLUMN_KEYS
  const rows = users.map((user) => {
    const values = { ...user, department: user.department?.name }
    return Object.fromEntries(columns.map((column) => [COLUMNS[column], values[column] ?? '']))
  })
  const name = format === 'school' ? 'danh-sach-gui-truong' : 'danh-sach-thanh-vien'
  return createExport(request, { kind: 'member', filename: `${name}-${new Date().toISOString().slice(0, 10)}.csv`, rows }, context)
}
