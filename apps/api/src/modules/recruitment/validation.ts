import { z } from 'zod'

import { ApplicationStatus } from '../../db/generated/enums.js'
import { cleanCode } from '../../lib/ids.js'
import { isZaloPhone, plainPhone, ZALO_RULE } from '../../lib/phone.js'
import { DraftQuestionsSchema, InterviewQuestionsSchema, QuestionsSchema } from '../../lib/questions.js'
import { lookupInput } from '../lookup/input.js'

// Trùng với đường dẫn có sẵn của web nên không dùng làm slug.
export const RESERVED_SLUGS = ['application-lookup', 'remind', 'new', 'edit', 'preview']

const day = (message: string) => z.string().datetime({ message })
const milestone = day('Ngày này chưa đúng.').nullable().optional()

const roundFields = {
  title: z.string().trim().min(3, 'Tên đợt cần ít nhất 3 ký tự.').max(200, 'Tên đợt tối đa 200 ký tự.'),
  slug: z
    .string()
    .min(3, 'Slug tối thiểu 3 ký tự')
    .max(100, 'Slug tối đa 100 ký tự')
    .regex(/^[a-z0-9-]+$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
    .refine((val) => !RESERVED_SLUGS.includes(val), { message: 'Slug này trùng với đường dẫn tĩnh của hệ thống' })
    .optional(),
  description: z.string().min(10, 'Mô tả tối thiểu 10 ký tự').max(5000, 'Mô tả tối đa 5000 ký tự').optional(),
  audience: z.string().min(5, 'Đối tượng tuyển tối thiểu 5 ký tự').max(1000, 'Đối tượng tối đa 1000 ký tự').optional(),
  requirements: z.string().min(5, 'Điều kiện ứng tuyển tối thiểu 5 ký tự').max(2000, 'Điều kiện tối đa 2000 ký tự').optional(),
  opensAt: day('Bạn chọn ngày bắt đầu nhận đơn nhé.'),
  closesAt: day('Bạn chọn ngày cuối nhận đơn nhé.'),
  departmentIds: z.array(z.string()).min(1, 'Bạn chọn ít nhất một ban mở tuyển nhé.'),
  targetCount: z.number('Bạn nhập một con số nhé.').int('Bạn nhập số nguyên nhé.').min(1, 'Ít nhất là 1 bạn.').max(500, 'Nhiều nhất là 500 bạn.').nullable().optional(),
  allowUndecided: z.boolean().optional(),
  interviewFrom: milestone,
  interviewTo: milestone,
  resultsBy: milestone,
  replyDueAt: milestone,
  firstMeetingAt: milestone,
  /** trống là tùy từng bạn */
  interviewMode: z.enum(['IN_PERSON', 'ONLINE']).nullable().optional(),
}

// Thứ tự các mốc kiểm ở service, vì khi sửa còn phải so với mốc đang lưu.
export const CreateRecruitmentRoundSchema = z.object({
  ...roundFields,
  /** không gửi thì chép từ đợt trước */
  questions: QuestionsSchema.optional(),
})

export const UpdateRecruitmentRoundSchema = z.object(roundFields).partial().extend({
  questions: QuestionsSchema.optional(),
  /** bản đang sửa; khác bản mới nhất thì 409 */
  updatedAt: z.string().datetime().optional(),
})

export const SaveQuestionsDraftSchema = z.object({
  questions: DraftQuestionsSchema,
  interviewQuestions: InterviewQuestionsSchema,
  updatedAt: z.string().datetime(),
})
export const PublishQuestionsSchema = z.object({ updatedAt: z.string().datetime() })

export const ChangeRoundStatusSchema = z.object({
  status: z.enum(['OPEN', 'CLOSED', 'ARCHIVED']),
})

const fullName = z.string().trim().min(2, 'Bạn ghi đủ họ và tên giúp tụi mình nhé.').max(100, 'Tên dài tối đa 100 ký tự.')
const phoneNumber = z.string().max(30, ZALO_RULE).transform(plainPhone).refine(isZaloPhone, ZALO_RULE)

const EMAIL_RULE = 'Email trường có đuôi @st.umt.edu.vn, bạn xem lại giúp tụi mình nhé.'

const applicantEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email tối đa 254 ký tự.')
  .pipe(z.email(EMAIL_RULE).regex(/@(st\.)?umt\.edu\.vn$/, EMAIL_RULE))
const studentId = z
  .string()
  .trim()
  .min(4, 'Mã số sinh viên có ít nhất 4 ký tự.')
  .max(20, 'Mã số sinh viên tối đa 20 ký tự.')
  .regex(/^[a-z0-9-]+$/i, 'Mã số sinh viên chỉ gồm chữ cái, chữ số và gạch ngang.')
  .toUpperCase()

/** Mã sau dấu # của link mời: 128 bit, viết bằng base64url. */
export const InviteTokenSchema = z.string().regex(/^[\w-]{22}$/)

export const SubmitApplicationSchema = z.object({
  applicantName: fullName,
  applicantEmail,
  studentId,
  cohort: z.string().regex(/^Khóa \d{1,2}$/, 'Bạn chọn khóa của mình nhé.'),
  major: z.string().trim().min(2, 'Bạn chọn ngành đang học nhé.').max(100, 'Tên ngành tối đa 100 ký tự.'),
  phoneNumber,
  /** `null` là "Mình chưa rõ", chỉ nhận khi đợt cho phép */
  desiredDepartmentId: z.string('Bạn chọn một ban, hoặc chọn Mình chưa rõ nhé.').min(1, 'Bạn chọn một ban, hoặc chọn Mình chưa rõ nhé.').nullable(),
  answers: z.record(z.string(), z.unknown()).optional().default({}),
  consent: z.literal(true, 'Bạn đánh dấu ô đồng ý để tụi mình được đọc đơn của bạn nhé.'),
  /** mở từ link mời; mã không còn hiệu lực thì đơn vẫn nhận như đơn thường */
  inviteToken: z.string().max(200).optional(),
})

/** Mời thẳng một bạn vào phỏng vấn (REC-22). `departmentId` null là chưa rõ ban. */
export const InviteSchema = z.object({
  fullName,
  phoneNumber,
  departmentId: z.string('Bạn chọn ban giúp tụi mình nhé.').min(1, 'Bạn chọn ban giúp tụi mình nhé.').nullable(),
})

// ─── NHẬP ĐƠN TỪ TỆP (REC-21) ─────────────────────────────────────────────────

/** Phần phải đúng thì đơn trong tệp mới nhập được. */
export const ImportRowSchema = z.object({ applicantName: fullName, applicantEmail, studentId })

/** Các ô của đơn ghép được với cột trong tệp. */
export const IMPORT_FIELDS = ['applicantName', 'applicantEmail', 'studentId', 'major', 'cohort', 'phoneNumber', 'department', 'submittedAt', 'consent'] as const
export type ImportField = (typeof IMPORT_FIELDS)[number]
/** `extra`: thành câu hỏi thêm của đơn; `skip`: không nhập cột này */
const importColumns = z.array(z.enum([...IMPORT_FIELDS, 'extra', 'skip'])).max(100, 'Tệp có nhiều cột quá, bạn bớt giúp nhé.')
export type ImportColumn = z.infer<typeof importColumns>[number]

const text = z.string().max(1_000_000, 'Tệp này dài quá, bạn chia ra nhập vài lần giúp nhé.')
const dateOrder = z.enum(['DMY', 'MDY']).optional()
/** Chưa gửi `columns` là mới đọc tên cột để ghép. */
export const ValidateImportSchema = z.object({ text, columns: importColumns.optional(), dateOrder })
export const CommitImportSchema = z.object({
  text,
  columns: importColumns,
  dateOrder: dateOrder.unwrap(),
  /** số đơn người nhập đã thấy ở bước xem trước */
  expected: z.number().int().min(1),
})

/** Ghi tên chờ nhắc khi mở đợt (REC-20). */
export const ReminderSchema = z.object({
  fullName,
  phoneNumber,
  consent: z.literal(true, 'Bạn đánh dấu ô đồng ý để tụi mình được giữ tên và số Zalo nhé.'),
  source: z.enum(['Trang Gia nhập', 'Ngày hội CLB']).default('Trang Gia nhập'),
})
export const CancelReminderSchema = z.object({ code: z.string().max(64).transform(cleanCode).pipe(z.string().min(1)) })

export type SubmitApplicationInput = z.infer<typeof SubmitApplicationSchema>

export const ReplyApplicationSchema = lookupInput.extend({ reply: z.enum(['JOIN', 'DECLINE']) })

// ─── ADMIN SCHEMAS (R5) ────────────────────────────────────────────────────────

export const AdminApplicationQuerySchema = z.object({
  status: z.enum(ApplicationStatus).optional(),
  departmentId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
})
export type AdminApplicationQueryInput = z.infer<typeof AdminApplicationQuerySchema>

export const AdminApplicationSearchSchema = AdminApplicationQuerySchema.extend({
  search: z.string().trim().optional(),
})
export type AdminApplicationSearchInput = z.infer<typeof AdminApplicationSearchSchema>

export const UpdateApplicationReviewSchema = z.object({
  internalNote: z.string().max(5000, 'Ghi chú tối đa 5000 ký tự').nullable().optional(),
  updatedAt: z.string().datetime({ message: 'Thời điểm cập nhật không hợp lệ' }),
})
export type UpdateApplicationReviewInput = z.infer<typeof UpdateApplicationReviewSchema>

export const ChangeApplicationStatusSchema = z.object({
  status: z.enum(ApplicationStatus),
  reason: z.string().trim().max(1000, 'Lý do tối đa 1000 ký tự').optional().nullable(),
  updatedAt: z.string().datetime({ message: 'Thời điểm cập nhật không hợp lệ' }),
}).superRefine((data, ctx) => {
  if (data.status === 'WITHDRAWN' && (!data.reason || data.reason.trim() === '')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Lý do rút đơn không được để trống khi rút đơn ứng viên',
      path: ['reason'],
    })
  }
})
export type ChangeApplicationStatusInput = z.infer<typeof ChangeApplicationStatusSchema>

export const AdminApplicationExportSchema = z.object({
  status: z.enum(ApplicationStatus).optional(),
  departmentId: z.string().optional(),
  search: z.string().trim().optional(),
})
export type AdminApplicationExportInput = z.infer<typeof AdminApplicationExportSchema>
export const AdminApplicationExportQuerySchema = AdminApplicationExportSchema
export type AdminApplicationExportQueryInput = AdminApplicationExportInput
