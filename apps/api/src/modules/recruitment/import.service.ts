import { randomUUID } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { readCsv } from '../../lib/csv.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { isZaloPhone, plainPhone } from '../../lib/phone.js'
import type { Question } from '../../lib/questions.js'
import { formatVnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { recordImportedConsents } from '../consent/service.js'
import { departmentKey } from '../members/import.js'
import { answerFor, type DateOrder, guessColumns, guessDateOrder, isConsent, questionFor, readCohort, readDate, restoreZero } from './importRows.js'
import { lockRound } from './questions.service.js'
import { CommitImportSchema, type ImportColumn, type ImportField, ImportRowSchema, ValidateImportSchema } from './validation.js'

type Client = Prisma.TransactionClient

const MAX_ROWS = 500
const MAX_QUESTIONS = 50
const REQUIRED: Partial<Record<ImportField, string>> = { applicantName: 'Họ và tên', applicantEmail: 'Email sinh viên UMT', studentId: 'MSSV', submittedAt: 'Ngày nộp', consent: 'Lời đồng ý' }

const problem = (path: string, message: string) => new z.ZodError([{ code: 'custom', path: [path], message, input: undefined }])

function readTable(text: string) {
  const [headers, ...rows] = readCsv(text) ?? []
  if (!headers) throw problem('text', 'Tụi mình chưa đọc được bảng này. Bạn thử lưu lại tệp ở dạng CSV UTF-8, hoặc dán thẳng từ Excel nhé.')
  if (headers.length < 2) throw problem('text', 'Dòng đầu cần có tên các cột. Bạn kiểm tra lại tệp giúp tụi mình nhé.')
  if (rows.length === 0) throw problem('text', 'Tệp này chưa có đơn nào.')
  if (rows.length > MAX_ROWS) throw problem('text', `Mỗi lần nhập tối đa ${MAX_ROWS} đơn, bạn chia ra vài lần giúp nhé.`)
  return { headers: headers.map((header) => header.trim()), rows }
}

function checkColumns(headers: readonly string[], columns: readonly ImportColumn[]) {
  if (columns.length !== headers.length) throw problem('columns', 'Các cột đã ghép không còn khớp với tệp. Bạn chọn lại tệp giúp nhé.')
  const fields = columns.filter((column) => column !== 'extra' && column !== 'skip')
  if (new Set(fields).size !== fields.length) throw problem('columns', 'Có hai cột đang ghép vào cùng một ô. Bạn chọn lại giúp nhé.')
  const missing = Object.entries(REQUIRED).flatMap(([field, label]) => (fields.includes(field as ImportField) ? [] : [label]))
  if (missing.length > 0) throw problem('columns', `Bạn ghép thêm ô ${missing.join(', ')} giúp tụi mình nhé.`)
}

/** `error`: đơn này không được nhập; `check`: vẫn ổn nhưng người nhập nên xem lại. */
type Note = { name: string; note: string; result: string; tone: 'error' | 'check' }

const dayMonth = (value: Date) => formatVnDay(value).slice(-5)

/** Đọc mọi dòng của tệp thành đơn sẽ nhập, kèm danh sách chỗ cần xem lại. Không ghi gì. */
async function readApplications(client: Client, roundId: string, text: string, columns: readonly ImportColumn[], wantedOrder: DateOrder | undefined) {
  const { headers, rows } = readTable(text)
  checkColumns(headers, columns)
  const now = new Date()
  const round = await client.recruitmentRound.findUnique({
    where: { id: roundId },
    select: { questions: true, departments: { select: { id: true, name: true, code: true } } },
  })
  if (!round) throw notFound()

  const at = (field: ImportField) => columns.indexOf(field)
  const cell = (row: readonly string[], field: ImportField) => row[at(field)]?.trim() ?? ''
  const guess = guessDateOrder(rows.map((row) => cell(row, 'submittedAt')), now)
  const order = wantedOrder ?? guess.order

  const existingQuestions = (round.questions ?? []) as unknown as Question[]
  const extras = columns.flatMap((column, index) => (column === 'extra' ? [{ index, question: questionFor(headers[index]!, existingQuestions) }] : []))

  const lines = rows.map((row, index) => ({
    row,
    label: cell(row, 'applicantName') || `Dòng ${index + 2}`,
    email: cell(row, 'applicantEmail').toLowerCase(),
    studentId: cell(row, 'studentId').toUpperCase(),
    submittedAt: readDate(cell(row, 'submittedAt'), order),
  }))
  const taken = await client.membershipApplication.findMany({
    where: {
      recruitmentRoundId: roundId,
      OR: [{ applicantEmail: { in: lines.map(({ email }) => email), mode: 'insensitive' } }, { studentId: { in: lines.map(({ studentId }) => studentId), mode: 'insensitive' } }],
    },
    select: { applicantEmail: true, studentId: true },
  })
  const same = (a: { email: string; studentId: string }, b: { email: string; studentId: string }) => (a.email !== '' && a.email === b.email) || (a.studentId !== '' && a.studentId === b.studentId)

  // Nộp nhiều lần thì chỉ xét bản mới nhất, kể cả khi bản đó thiếu lời đồng ý mà bản cũ có.
  const kept: { line: (typeof lines)[number]; dates: Date[] }[] = []
  const notes: Note[] = []
  let skipped = 0
  let duplicates = 0
  const reject = (name: string, note: string) => {
    skipped += 1
    notes.push({ name, note, result: 'Không nhập', tone: 'error' })
  }
  for (const line of lines) {
    if (!line.submittedAt) reject(line.label, 'Tụi mình chưa đọc được ngày nộp của đơn này.')
    else if (line.submittedAt > now) reject(line.label, `Ngày nộp ${dayMonth(line.submittedAt)} chưa tới, bạn xem lại giúp nhé.`)
  }
  const readable = lines.filter(({ submittedAt }) => submittedAt && submittedAt <= now).sort((a, b) => b.submittedAt!.getTime() - a.submittedAt!.getTime())
  for (const line of readable) {
    const newer = kept.find((entry) => same(entry.line, line))
    if (newer) {
      duplicates += 1
      newer.dates.unshift(line.submittedAt!)
    } else kept.push({ line, dates: [line.submittedAt!] })
  }

  const applications: (Omit<Prisma.MembershipApplicationCreateManyInput, 'recruitmentRoundId' | 'profileCode' | 'id'> & { submittedAt: Date })[] = []
  let missingPhone = 0
  for (const { line, dates } of kept) {
    const { row, label } = line
    const submittedAt = line.submittedAt!
    const check = (note: string, result: string) => notes.push({ name: label, note, result, tone: 'check' })
    if (taken.some((application) => same(line, { email: application.applicantEmail.toLowerCase(), studentId: application.studentId.toUpperCase() }))) {
      duplicates += 1
      check('Bạn ấy đã có đơn trong đợt này trên web.', 'Giữ đơn trên web')
      continue
    }
    if (!isConsent(cell(row, 'consent'))) {
      reject(label, 'Đơn này chưa có lời đồng ý cho CLB xử lý dữ liệu.')
      continue
    }
    const person = ImportRowSchema.safeParse({ applicantName: cell(row, 'applicantName'), applicantEmail: line.email, studentId: line.studentId })
    if (!person.success) {
      reject(label, [...new Set(person.error.issues.map(({ message }) => message))].join(' '))
      continue
    }

    if (dates.length > 1) {
      const days = [...new Set(dates.map(dayMonth))]
      const last = days.at(-1)!
      if (dates.length > 2) check(`Nộp ${dates.length} lần, lần cuối ngày ${last}`, 'Giữ bản nộp sau')
      else if (days.length === 1) check(`Nộp hai lần ngày ${last}`, 'Giữ bản nộp sau')
      else check(`Nộp ${days[0]} và ${last}`, `Giữ bản ${last}`)
    }

    const phone = plainPhone(restoreZero(cell(row, 'phoneNumber')))
    const phoneNumber = isZaloPhone(phone) ? phone : null
    if (!phoneNumber) {
      missingPhone += 1
      check(phone ? 'Số Zalo của bạn ấy chưa đúng nhưng vẫn có email.' : 'Bạn ấy chưa ghi số Zalo nhưng vẫn có email.', 'Vẫn nhập đơn')
    }

    const wanted = cell(row, 'department')
    const department = wanted && round.departments.find(({ name, code }) => [name, code].some((value) => departmentKey(value) === departmentKey(wanted)))
    if (wanted && !department && !/chưa|không (rõ|biết)/i.test(wanted.normalize('NFC'))) check(`Đợt này không có ban “${wanted.slice(0, 60)}”.`, 'Để chưa chọn ban')

    applications.push({
      ...person.data,
      phoneNumber,
      major: cell(row, 'major').slice(0, 100) || null,
      cohort: readCohort(cell(row, 'cohort'), headers[at('cohort')] ?? '', submittedAt),
      desiredDepartmentId: department ? department.id : null,
      answers: Object.fromEntries(extras.flatMap(({ index, question }) => {
        const answer = answerFor(question, row[index] ?? '')
        return answer === undefined ? [] : [[question.id, answer]]
      })),
      status: 'NEW',
      source: 'IMPORT',
      submittedAt,
    })
  }

  const days = readable.map(({ submittedAt }) => submittedAt!)
  return {
    applications,
    newQuestions: extras.map(({ question }) => question).filter(({ id }, index, all) => !existingQuestions.some((known) => known.id === id) && all.findIndex((other) => other.id === id) === index),
    preview: {
      total: rows.length,
      ready: applications.length,
      duplicates,
      missingPhone,
      skipped,
      notes: notes.sort((a, b) => Number(b.tone === 'error') - Number(a.tone === 'error')),
      dates: { order, sure: guess.sure, from: days.at(-1) ?? null, to: days[0] ?? null },
    },
  }
}

/** Đọc tệp để ghép cột (chưa gửi `columns`), hoặc xem trước kết quả. Chưa ghi gì. */
export async function validateImport(roundId: string, rawBody: unknown) {
  const { text, columns, dateOrder } = ValidateImportSchema.parse(rawBody)
  if (columns) return (await readApplications(db, roundId, text, columns, dateOrder)).preview
  if ((await db.recruitmentRound.count({ where: { id: roundId } })) === 0) throw notFound()
  const { headers, rows } = readTable(text)
  return { headers, rowCount: rows.length, columns: guessColumns(headers, rows) }
}

/** Nhập cả tệp trong một giao dịch, giữ ngày nộp và lời đồng ý gốc (REC-21). Không gửi email cho các bạn. */
export async function commitImport(request: FastifyRequest, roundId: string, rawBody: unknown) {
  const { text, columns, dateOrder, expected } = CommitImportSchema.parse(rawBody)
  return db.$transaction(
    async (tx) => {
      // Khóa đợt: trong lúc nhập không ai nộp đơn chen vào, và bấm Nhập hai lần thì lượt sau thấy đơn đã có.
      const { status } = await lockRound(tx, roundId)
      if (status === 'ARCHIVED') throw conflict('Đợt này đã lưu trữ nên không nhập thêm đơn được nữa.')
      const { applications, newQuestions, preview } = await readApplications(tx, roundId, text, columns, dateOrder)
      if (applications.length !== expected) throw conflict('Vừa có thay đổi trong danh sách đơn của đợt. Bạn xem trước lại rồi nhập nhé.')

      if (newQuestions.length > 0) {
        const { questions, questionsDraft } = await tx.recruitmentRound.findUniqueOrThrow({ where: { id: roundId }, select: { questions: true, questionsDraft: true } })
        const withNew = (list: Prisma.JsonValue) => [...(list as Prisma.InputJsonArray), ...newQuestions]
        if (withNew(questions).length > MAX_QUESTIONS) throw conflict(`Mỗi đợt có tối đa ${MAX_QUESTIONS} câu hỏi. Bạn chọn Không nhập cho bớt vài cột câu hỏi thêm nhé.`)
        // Bản đang soạn cũng cần các câu này, vì câu đã có đơn trả lời thì không được thiếu lúc đưa lên web.
        await tx.recruitmentRound.update({ where: { id: roundId }, data: { questions: withNew(questions), ...(questionsDraft ? { questionsDraft: withNew(questionsDraft) } : {}) } })
      }

      const rows = applications.map((application) => ({ ...application, id: randomUUID() as string, profileCode: publicCode(12), recruitmentRoundId: roundId }))
      await tx.membershipApplication.createMany({ data: rows })
      await recordImportedConsents(tx, rows)
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.APPLICATION_IMPORT,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          targetType: 'RecruitmentRound',
          targetId: roundId,
          metadata: { imported: rows.length, duplicates: preview.duplicates, skipped: preview.skipped },
        },
        tx,
      )
      return { imported: rows.length }
    },
    { timeout: 20_000 },
  )
}

/** Đợt này đã nhập mấy đơn, và sau lần nhập cuối đã có ai xóa biểu mẫu, tệp ở ngoài chưa. */
export async function importState(roundId: string) {
  if ((await db.recruitmentRound.count({ where: { id: roundId } })) === 0) throw notFound()
  const last = (action: string) =>
    db.auditLog.findFirst({
      where: { action, targetType: 'RecruitmentRound', targetId: roundId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, actor: { select: { fullName: true } } },
    })
  const [imported, cleaned] = await Promise.all([last(AUDIT_ACTIONS.APPLICATION_IMPORT), last(AUDIT_ACTIONS.APPLICATION_IMPORT_CLEANUP)])
  return {
    importedAt: imported?.createdAt ?? null,
    cleaned: imported && cleaned && cleaned.createdAt >= imported.createdAt ? { at: cleaned.createdAt, by: cleaned.actor?.fullName ?? null } : null,
  }
}

/** Người nhập xác nhận đã xóa biểu mẫu và tệp ở ngoài, để dữ liệu chỉ còn một nơi. */
export async function markImportCleaned(request: FastifyRequest, roundId: string) {
  const state = await importState(roundId)
  if (!state.importedAt) throw conflict('Đợt này chưa nhập đơn nào từ tệp.')
  if (state.cleaned) return state
  await audit(request, {
    action: AUDIT_ACTIONS.APPLICATION_IMPORT_CLEANUP,
    category: AuditCategory.BUSINESS,
    result: AuditResult.SUCCESS,
    targetType: 'RecruitmentRound',
    targetId: roundId,
  })
  return importState(roundId)
}
