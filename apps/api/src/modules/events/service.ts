import type { FastifyBaseLogger, FastifyRequest } from 'fastify'
import { type EventPaperKind, type EventStatus, Prisma, type PrismaClient } from '../../db/generated/client.js'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, publicCode, slugify } from '../../lib/ids.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { isZaloPhone, plainPhone, ZALO_RULE } from '../../lib/phone.js'
import { checkAnswers, QuestionsSchema, type Question, visibleQuestions } from '../../lib/questions.js'
import { formatVnDateTime, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { canAccessDepartment, currentUser, departmentScope, hasRole, type AuthUser } from '../auth/rbac.js'
import { hasActiveConsent, recordConsent, revokeConsent } from '../consent/service.js'
import { eventOrganizerFaces } from '../faces/people.js'
import { enqueueEmail, enqueueEmails } from '../email/service.js'
import { LOOKUP_NOT_FOUND, lookupInput } from '../lookup/input.js'
import { notify } from '../notices/notify.js'
import { CONTEST_TYPE, syncCertificates } from './certificates.js'
import { contestResultOf, judgeAccount, publicRulesId, publicRulesSelect, releaseJudgeAccounts } from './contest.js'
import { CONTACT_CONSENT, CONTEST_CONSENT, CONTEST_NAME_CONSENT, CONTEST_PHOTO_CONSENT, guestConsent } from './guestConsent.js'
import { type ScheduleChange, scheduleChange } from './scheduleChange.js'

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

/** Ô chữ không bắt buộc: để trống thì lưu null. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === '' ? null : value))

/** Query params cho danh sách sự kiện công khai (E2). */
export const eventListQuery = pageQuery.extend({
  // Lọc theo loại sự kiện (tùy chọn), vd. Workshop
  type: z.string().trim().min(1).max(50).optional(),
  // Chế độ lịch tháng: "2026-10"; lọc theo ngày Việt Nam (BR-14)
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng này chưa đúng, bạn chọn lại tháng giúp tụi mình nhé.').optional(),
  // Tab Sắp tới, Đã qua của trang Sự kiện
  when: z.enum(['upcoming', 'past'], 'Bạn chọn xem buổi sắp tới hoặc buổi đã qua nhé.').optional(),
})

export type EventListQuery = z.infer<typeof eventListQuery>

/** Cấu phần chung của hai loại query trên mà các hàm liệt kê dùng (E2, E5). */
type EventPageQuery = Pick<EventListQuery, 'page' | 'pageSize' | 'type' | 'month'>

// ─── TRUY VẤN CHUNG ──────────────────────────────────────────────────────────

/** Sự kiện công khai: đã công bố, đã hủy hoặc đã kết thúc. Nháp, lưu trữ, nội bộ coi như không tồn tại (docs/02 §12). */
export const publicVisible: Prisma.EventWhereInput = {
  audience: 'PUBLIC',
  status: { in: ['PUBLISHED', 'CANCELLED', 'ENDED'] },
}

/** Chỉ select các trường cần hiển thị — KHÔNG lấy createdById, departmentId, audience và các trường điểm danh. */
export const eventListSelect = {
  slug: true,
  title: true,
  coverImageUrl: true,
  eventType: true,
  status: true,
  startAt: true,
  endAt: true,
  location: true,
  onlineUrl: true,
} as const

/**
 * Đổi link họp thành `isOnline`: link chỉ trả cho người đã có chỗ, người khác chỉ cần biết buổi diễn ra trực tuyến.
 */
export function hideOnlineUrl<T extends { onlineUrl: string | null }>({ onlineUrl, ...event }: T) {
  return { ...event, isOnline: onlineUrl !== null }
}

const seatCount = { select: { registrations: { where: { status: 'REGISTERED' } } } } satisfies Prisma.EventSelect['_count']
/** Bài kể lại buổi mới nhất, chỉ tính bài ai cũng đọc được. */
export const recapPost = {
  where: { status: 'PUBLISHED', scope: 'PUBLIC' },
  orderBy: { publishedAt: 'desc' },
  select: { slug: true },
  take: 1,
} satisfies Prisma.EventSelect['posts']

/**
 * Khách phải giữ chỗ khi buổi có giới hạn chỗ, họp online (link chỉ gửi người giữ chỗ), là cuộc thi hoặc có câu hỏi thêm.
 * Còn lại thì cứ tới; ai vẫn gửi giữ chỗ thì API vẫn nhận.
 */
const guestNeedsSeat = (event: { capacity: number | null; onlineUrl: string | null; eventType: string; questions: Prisma.JsonValue }) =>
  event.capacity !== null || event.onlineUrl !== null || event.eventType === CONTEST_TYPE || visibleQuestions(event.questions as Question[], null).length > 0

const publicListSelect = {
  ...eventListSelect,
  id: true,
  summary: true,
  capacity: true,
  questions: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  allowGuestRegistration: true,
  postponedAt: true,
  qualifierStartAt: true,
  publicNote: true,
  attendanceFinalizedAt: true,
  yearProgram: { select: { year: true } },
  posts: recapPost,
  _count: seatCount,
} satisfies Prisma.EventSelect

/** Thêm số chỗ cho mọi buổi; buổi đã qua thêm số bạn có mặt (khi đã chốt điểm danh), câu số liệu và bài kể lại. */
async function toPublicList(rows: Prisma.EventGetPayload<{ select: typeof publicListSelect }>[]) {
  const finalized = rows.filter((row) => row.attendanceFinalizedAt).map((row) => row.id)
  const present = await db.eventRegistration.groupBy({
    by: ['eventId'],
    where: { eventId: { in: finalized }, status: 'REGISTERED', attendanceStatus: 'PRESENT' },
    _count: true,
  })
  const presentOf = new Map(present.map((row) => [row.eventId, row._count]))
  return rows.map(({ id, questions, postponedAt, publicNote, attendanceFinalizedAt, yearProgram, posts, _count, ...row }) => ({
    ...hideOnlineUrl(row),
    needsSeat: guestNeedsSeat({ ...row, questions }),
    isPostponed: postponedAt !== null,
    registeredCount: _count.registrations,
    attendedCount: attendanceFinalizedAt ? (presentOf.get(id) ?? 0) : null,
    publicNote,
    recapSlug: posts[0]?.slug ?? null,
    /** năm học để xếp nhóm: theo kế hoạch năm nếu có, không thì theo ngày diễn ra */
    year: yearProgram?.year ?? schoolYearOf(row.startAt),
  }))
}

const eventDetailSelect = {
  ...eventListSelect,
  id: true,
  description: true,
  summary: true,
  agenda: true,
  speaker: true,
  speakerNote: true,
  arriveAt: true,
  bringNote: true,
  mapUrl: true,
  partner: true,
  department: { select: { name: true, description: true } },
  contactPoint: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  capacity: true,
  allowGuestRegistration: true,
  cancelReason: true,
  postponedAt: true,
  postponeReason: true,
  questions: true,
  posts: recapPost,
  _count: seatCount,
} satisfies Prisma.EventSelect

// Việt Nam không có giờ mùa hè: lịch VN = UTC + 7h cố định (BR-14).
const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000

/** Cửa sổ [bắt đầu, kết thúc) của tháng "YYYY-MM" theo ngày Việt Nam, quy về UTC để so với cột startAt. */
function monthWindowUtc(month: string) {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1) - VN_UTC_OFFSET_MS),
    end: new Date(Date.UTC(year, monthNumber, 1) - VN_UTC_OFFSET_MS),
  }
}

const typeFilter = (type?: string) => (type ? { eventType: type } : {})

// ─── DANH SÁCH ───────────────────────────────────────────────────────────────

/**
 * Danh sách trong tháng (?month=): mọi sự kiện nhìn được bắt đầu trong tháng, xếp theo giờ bắt đầu —
 * dùng cho chế độ lịch (PUB-04). Dùng chung cho trang công khai (E2) và portal thành viên (E5),
 * chỉ khác bộ lọc nhìn được và các trường trả ra.
 */
export async function listEventsInMonth<S extends Prisma.EventSelect>(
  query: EventPageQuery,
  month: string,
  visible: Prisma.EventWhereInput,
  select: S,
) {
  const window = monthWindowUtc(month)
  const where: Prisma.EventWhereInput = {
    ...visible,
    startAt: { gte: window.start, lt: window.end },
    ...typeFilter(query.type),
  }
  const [items, total] = await db.$transaction([
    db.event.findMany({ where, orderBy: [{ startAt: 'asc' }, { id: 'asc' }], select, ...pageArgs(query) }),
    db.event.count({ where }),
  ])
  return toPage(items, total, query)
}

/**
 * Danh sách mặc định như trang đã hứa ở E1: sắp diễn ra (gần nhất trước) → đã hủy → đã kết thúc
 * (mới nhất trước). PUBLISHED đã qua endAt chưa kịp chuyển ENDED bởi tác vụ event-end cũng tính
 * như đã kết thúc. Dùng chung cho trang công khai (E2) và portal thành viên (E5).
 */
export async function listEventsUpcomingFirst<S extends Prisma.EventSelect>(
  query: EventPageQuery,
  visible: Prisma.EventWhereInput,
  select: S,
) {
  const now = new Date()
  // Điều kiện từng nhóm GỘP bằng AND với bộ lọc nhìn được: spread đè tên khóa sẽ làm mất `OR` của
  // bộ lọc nhìn được (vd. portal E5 diễn đạt phạm vi xem bằng OR) và ÂM THẦM MỞ rộng phạm vi nhóm.
  const groups: { where: Prisma.EventWhereInput; direction: 'asc' | 'desc' }[] = [
    {
      // Buổi đang hoãn chưa diễn ra, dù giờ cũ đã qua.
      where: { AND: [visible, { status: 'PUBLISHED', OR: [{ endAt: { gte: now } }, { postponedAt: { not: null } }] }, typeFilter(query.type)] },
      direction: 'asc',
    },
    {
      where: { AND: [visible, { status: 'CANCELLED' }, typeFilter(query.type)] },
      direction: 'desc',
    },
    {
      where: {
        AND: [visible, { OR: [{ status: 'ENDED' }, { status: 'PUBLISHED', postponedAt: null, endAt: { lt: now } }] }, typeFilter(query.type)],
      },
      direction: 'desc',
    },
  ]

  return pageOfGroups(query, groups, select)
}

/** Một trang của nhiều nhóm nối tiếp nhau, mỗi nhóm xếp theo giờ bắt đầu theo chiều riêng. */
export async function pageOfGroups<S extends Prisma.EventSelect>(
  query: Pick<EventPageQuery, 'page' | 'pageSize'>,
  groups: { where: Prisma.EventWhereInput; direction: 'asc' | 'desc' }[],
  select: S,
) {
  // Đếm và lấy dòng PHẢI thấy cùng một ảnh chụp dữ liệu: cửa sổ từng nhóm trên trang tính theo số
  // đếm, nên chèn/xóa sự kiện xen vào giữa lúc đếm và lúc lấy (test chạy song song, hoặc người
  // dùng tạo sự kiện thật) làm cửa sổ lệch và ÂM THẦM RƠI sự kiện khỏi trang. RepeatableRead chốt
  // ảnh chụp từ câu lệnh đầu tiên cho cả transaction, chèn/xóa cùng lúc không còn ảnh hưởng.
  return db.$transaction(
    async (tx) => {
      const counts = await Promise.all(groups.map((group) => tx.event.count({ where: group.where })))
      const total = counts.reduce((sum, count) => sum + count, 0)
      const { skip, take } = pageArgs(query)

      // Mỗi nhóm chiếm một đoạn liên tiếp trên trang; chỉ truy vấn nhóm giao với trang hiện tại.
      const chunks = await Promise.all(
        groups.map((group, index) => {
          const groupStart = counts.slice(0, index).reduce((sum, count) => sum + count, 0)
          const groupCount = counts[index] ?? 0
          const overlapStart = Math.max(skip - groupStart, 0)
          const overlapEnd = Math.min(skip + take - groupStart, groupCount)
          if (overlapEnd <= overlapStart) return Promise.resolve([])
          return tx.event.findMany({
            where: group.where,
            orderBy: [{ startAt: group.direction }, { id: group.direction }],
            skip: overlapStart,
            take: overlapEnd - overlapStart,
            select,
          })
        }),
      )

      return toPage(chunks.flat(), total, query)
    },
    { isolationLevel: 'RepeatableRead' },
  )
}

/** Danh sách sự kiện công khai: lịch tháng (?month=), tab (?when=), không có gì thì sắp tới trước rồi tới đã qua. */
export async function listPublicEvents(rawQuery: unknown) {
  const query = eventListQuery.parse(rawQuery)
  const now = new Date()
  const type = typeFilter(query.type)

  const load = () => {
    if (query.month) return listEventsInMonth(query, query.month, publicVisible, publicListSelect)
    if (query.when === 'upcoming') {
      // Buổi hoãn, buổi hủy chưa tới ngày vẫn hiện để bạn đã giữ chỗ khỏi đi nhầm, nhưng đứng sau buổi đi được.
      const off: Prisma.EventWhereInput = { OR: [{ status: 'CANCELLED', endAt: { gte: now } }, { status: 'PUBLISHED', postponedAt: { not: null } }] }
      return pageOfGroups(
        query,
        [
          { where: { AND: [publicVisible, type, { status: 'PUBLISHED', postponedAt: null, endAt: { gte: now } }] }, direction: 'asc' },
          { where: { AND: [publicVisible, type, off] }, direction: 'asc' },
        ],
        publicListSelect,
      )
    }
    if (query.when === 'past') {
      const over: Prisma.EventWhereInput = { OR: [{ status: 'ENDED' }, { status: 'PUBLISHED', postponedAt: null, endAt: { lt: now } }] }
      return pageOfGroups(query, [{ where: { AND: [publicVisible, type, over] }, direction: 'desc' }], publicListSelect)
    }
    return listEventsUpcomingFirst(query, publicVisible, publicListSelect)
  }
  const page = await load()
  return { ...page, items: await toPublicList(page.items) }
}

// ─── CHI TIẾT ────────────────────────────────────────────────────────────────

/** Không trả id tài khoản ra ngoài. */
const publicOrganizers = async (eventId: string) => (await eventOrganizerFaces(eventId)).map(({ userId: _userId, ...face }) => face)

/** Chi tiết sự kiện công khai theo slug; không có, nháp, lưu trữ hay nội bộ thì 404 (docs/02 §12). */
export async function getPublicEventBySlug(slug: string) {
  const event = await db.event.findFirst({ where: { slug, ...publicVisible }, select: eventDetailSelect })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này, hoặc buổi này không còn mở công khai.')
  const { department, postponedAt, questions, posts, _count, ...rest } = event
  return {
    ...hideOnlineUrl(rest),
    organizers: await publicOrganizers(event.id),
    needsSeat: guestNeedsSeat(event),
    isPostponed: postponedAt !== null,
    departmentName: department?.name ?? null,
    departmentDescription: department?.description ?? null,
    registeredCount: _count.registrations,
    recapSlug: posts[0]?.slug ?? null,
    questions: visibleQuestions(questions as Question[], null),
  }
}

// ─── ĐĂNG KÝ CỦA KHÁCH (E3) ─────────────────────────────────────────────────

/** Một câu cho cả hết chỗ lẫn trùng email, để không ai dò được email nào đã giữ chỗ (SEC-05, SEC-08). */
export const DUPLICATE_REGISTRATION_MESSAGE =
  'Buổi này có thể vừa hết chỗ, hoặc email này đã giữ chỗ rồi. Bạn kiểm tra ở Xem lại đơn, vé nhé.'

const guestText = (message: string, max: number) => z.string(message).trim().min(1, message).max(max, `Bạn ghi gọn trong ${max} ký tự giúp tụi mình nhé.`)

/** Câu hỏi về trường lớp tùy nơi bạn đang học: MSSV và lớp chỉ hỏi sinh viên UMT (EVT-10). */
export const guestRegistrationInput = z
  .object({
    fullName: guestText('Bạn cho tụi mình biết họ và tên nhé.', 100),
    email: z.string('Bạn để lại email giúp tụi mình nhé.').trim().max(120, 'Email dài tối đa 120 ký tự.').pipe(z.email('Email này chưa đúng, bạn xem lại giúp tụi mình nhé.')).transform((value) => value.toLowerCase()),
    phoneNumber: z
      .string()
      .max(30)
      .nullish()
      .transform((value) => (value?.trim() ? plainPhone(value) : null))
      .refine((value) => value === null || isZaloPhone(value), ZALO_RULE),
    guestKind: z.enum(['UMT', 'OTHER_SCHOOL', 'WORKING'], 'Bạn chọn nơi mình đang học hoặc đi làm nhé.').default('UMT'),
    studentId: z.string().trim().nullish().transform((value) => value || null),
    className: optionalText(30),
    school: optionalText(120),
    answers: z.record(z.string(), z.unknown()).default({}),
    // Chưa đánh dấu ô đồng ý thì không giữ chỗ (FLOW-14, DATA-07)
    consent: z.literal(true, 'Bạn đánh dấu ô đồng ý để tụi mình được giữ thông tin của bạn nhé.'),
    /** cho giữ số Zalo để mời vào buổi sau */
    keepContact: z.boolean().default(false),
  })
  .superRefine((input, ctx) => {
    if (input.guestKind === 'UMT' && !/^[A-Za-z0-9-]{4,20}$/.test(input.studentId ?? '')) {
      const message = input.studentId ? 'MSSV gồm 4 tới 20 chữ cái, chữ số, bạn xem lại giúp tụi mình nhé.' : 'Bạn điền mã số sinh viên giúp tụi mình nhé.'
      ctx.addIssue({ code: 'custom', path: ['studentId'], message })
    }
    if (input.keepContact && !input.phoneNumber) {
      ctx.addIssue({ code: 'custom', path: ['phoneNumber'], message: 'Bạn để lại số Zalo để tụi mình mời bạn, hoặc bỏ đánh dấu ô mời buổi sau nhé.' })
    }
  })

const SCHOOL_EMAIL = 'Bạn dùng email trường có đuôi @st.umt.edu.vn hoặc @umt.edu.vn nhé.'
const contestantFields = {
  fullName: guestText('Bạn cho tụi mình biết họ và tên nhé.', 100),
  studentId: z.string('Bạn điền mã số sinh viên giúp tụi mình nhé.').trim().regex(/^[A-Za-z0-9-]{4,20}$/, 'MSSV gồm 4 tới 20 chữ cái, chữ số, bạn xem lại giúp tụi mình nhé.'),
  cohort: z.string('Bạn chọn khóa của mình nhé.').trim().regex(/^Khóa \d{1,2}$/, 'Bạn chọn khóa của mình nhé.'),
  faculty: guestText('Bạn cho tụi mình biết bạn học khoa nào nhé.', 100),
  phoneNumber: z.string('Bạn để lại số Zalo để tụi mình nhắn khi cần nhé.').max(30, ZALO_RULE).transform(plainPhone).refine(isZaloPhone, ZALO_RULE),
  /** chưa có thì để trống, ban tổ chức cấp sau */
  judgeAccount,
}

/** Đăng ký dự thi: chỉ sinh viên UMT, bằng email trường. */
export const contestRegistrationInput = z.object({
  ...contestantFields,
  email: z.string('Bạn để lại email trường giúp tụi mình nhé.').trim().toLowerCase().max(120, 'Email dài tối đa 120 ký tự.').pipe(z.email(SCHOOL_EMAIL).regex(/@(st\.)?umt\.edu\.vn$/, SCHOOL_EMAIL)),
  consent: z.literal(true, 'Bạn đánh dấu ô đồng ý để tụi mình được giữ thông tin của bạn nhé.'),
  allowPhoto: z.boolean().default(false),
  publicName: z.boolean().default(false),
})
type Contestant = Omit<z.infer<typeof contestRegistrationInput>, 'email' | 'consent' | 'allowPhoto' | 'publicName'>

/** Như câu của giữ chỗ: không cho biết email hay MSSV nào đã đăng ký. */
const DUPLICATE_CONTESTANT_MESSAGE =
  'Email hoặc MSSV này có thể đã đăng ký rồi, hoặc cuộc thi vừa đủ người. Bạn kiểm tra ở Xem lại đơn, vé nhé.'

/** Cột của thí sinh sau khi soát trùng MSSV và tài khoản. Gọi khi đã khóa dòng sự kiện. `current` là dòng đang sửa hoặc đăng ký lại. */
async function contestantData(tx: Prisma.TransactionClient, eventId: string, input: Contestant, current: { id: string; judgeAccount: string | null } | null) {
  const others = { eventId, status: 'REGISTERED' as const, ...(current ? { id: { not: current.id } } : {}) }
  const studentId = { equals: input.studentId, mode: 'insensitive' as const }
  if ((await tx.eventRegistration.count({ where: { ...others, OR: [{ guestStudentId: studentId }, { user: { studentId } }] } })) > 0) throw conflict(DUPLICATE_CONTESTANT_MESSAGE)
  // Để trống nghĩa là chưa biết, không phải xóa tài khoản ban tổ chức đã cấp.
  const account = input.judgeAccount ?? current?.judgeAccount ?? null
  if (account && account !== current?.judgeAccount) {
    if ((await tx.eventRegistration.count({ where: { ...others, judgeAccount: account } })) > 0) {
      throw conflict('Tài khoản này đã có bạn khác dùng rồi. Bạn kiểm tra lại, hoặc để trống để tụi mình cấp nhé.', { field: 'judgeAccount' })
    }
    await releaseJudgeAccounts(tx, eventId, [account])
  }
  return {
    guestFullName: input.fullName,
    guestPhone: input.phoneNumber,
    guestKind: 'UMT' as const,
    guestStudentId: input.studentId,
    guestCohort: input.cohort,
    guestFaculty: input.faculty,
    judgeAccount: account,
  }
}

/** Khung thời gian đăng ký cần kiểm tra trên sự kiện (BR-08). */
type RegistrationWindow = {
  status: EventStatus
  postponedAt: Date | null
  allowGuestRegistration: boolean
  registrationOpensAt: Date | null
  registrationClosesAt: Date | null
  attendanceFinalizedAt: Date | null
  endAt: Date
}

// Giờ Việt Nam = UTC + 7h cố định (BR-14): định dạng qua formatVnDateTime (lib/vnTime).

/**
 * Sự kiện có nhận đăng ký không (BR-08): đúng trạng thái, trong cửa sổ đăng ký, chưa qua thời điểm
 * diễn ra. Dùng chung cho khách (E3) và thành viên (E5); không đạt thì 409 kèm lý do rõ ràng (FLOW-14).
 */
function ensureEventOpenForRegistration(event: RegistrationWindow, now = new Date()) {
  if (event.status === 'CANCELLED') throw conflict('Buổi này đã bị hủy rồi, tụi mình xin lỗi bạn nhiều nhé.')
  if (event.status !== 'PUBLISHED') throw conflict('Buổi này đã kết thúc rồi. Bạn ghé xem các buổi sắp tới nhé.')
  if (event.attendanceFinalizedAt) throw conflict('Buổi này đã chốt điểm danh nên tụi mình không nhận giữ chỗ nữa. Bạn ghé xem các buổi sắp tới nhé.')
  if (event.postponedAt) throw conflict('Buổi này đang tạm hoãn. Khi có ngày mới, tụi mình sẽ nhận giữ chỗ lại nhé.')
  if (event.registrationOpensAt && now < event.registrationOpensAt) {
    throw conflict(`Buổi này chưa mở giữ chỗ. Tụi mình nhận giữ chỗ từ ${formatVnDateTime(event.registrationOpensAt)}, bạn quay lại sau nhé.`)
  }
  if (event.registrationClosesAt && now > event.registrationClosesAt) {
    throw conflict(`Buổi này đã ngừng nhận giữ chỗ từ ${formatVnDateTime(event.registrationClosesAt)}. Nếu vẫn muốn đi, bạn nhắn fanpage hỏi thử tụi mình nhé.`)
  }
  // PUBLISHED đã qua thời điểm diễn ra (tác vụ event-end chưa kịp chuyển trạng thái) cũng hết nhận đăng ký,
  // kể cả khi registrationClosesAt để trống (BR-08); cùng phép so sánh với tác vụ event-end (endAt < now).
  if (event.endAt < now) throw conflict('Buổi này đã diễn ra rồi. Bạn ghé xem các buổi sắp tới nhé.')
}

/** Sự kiện có nhận đăng ký của khách không? Cộng thêm điều kiện cho phép khách ngoài điều kiện chung. */
function ensureEventAcceptsGuests(event: RegistrationWindow, now = new Date()) {
  ensureEventOpenForRegistration(event, now)
  if (!event.allowGuestRegistration) throw conflict('Buổi này không mở cho khách ngoài APC. Nếu là thành viên, bạn đăng nhập để giữ chỗ nhé.')
}

const eventWindowSelect = {
  status: true,
  postponedAt: true,
  allowGuestRegistration: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  attendanceFinalizedAt: true,
  capacity: true,
  endAt: true,
} satisfies Prisma.EventSelect

/**
 * Khách giữ chỗ (FLOW-14 luồng 2, EVT-10 đến EVT-14). Trả mã và vé để hiện ngay một lần (STATE-02); mã cũng nằm trong
 * email xác nhận, không ghi vào log hay audit (SEC-09).
 *
 * Một transaction (BR-08): khóa dòng sự kiện (`FOR UPDATE`) để hai người bấm cùng lúc được xử lý tuần tự rồi mới đếm chỗ,
 * nên không vượt số chỗ. Email lỗi thì gửi lại sau, chỗ vẫn giữ (BR-17).
 */
export async function registerGuest(rawInput: unknown, slug: string) {
  // Sự kiện phải tồn tại và đang công khai: nháp, lưu trữ hay nội bộ coi như không có (docs/02 §12 → 404).
  const event = await db.event.findFirst({
    where: { slug, ...publicVisible },
    select: { id: true, eventType: true, ...eventWindowSelect },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này, hoặc buổi này không còn mở công khai.')
  // Cuộc thi hỏi thêm khóa, khoa, tài khoản máy chấm.
  const contestant = event.eventType === CONTEST_TYPE ? contestRegistrationInput.parse(rawInput) : null
  const attendee = contestant ? null : guestRegistrationInput.parse(rawInput)
  const { email } = (contestant ?? attendee)!
  const duplicateMessage = contestant ? DUPLICATE_CONTESTANT_MESSAGE : DUPLICATE_REGISTRATION_MESSAGE
  ensureEventAcceptsGuests(event)

  try {
    return await db.$transaction(async (tx) => {
      // Khóa dòng sự kiện: đăng ký/hủy song song xếp hàng ở đây, đếm chỗ sau khi hàng trước xong.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${event.id} FOR UPDATE`
      if (locked.length === 0) throw notFound('Tụi mình không tìm thấy buổi này, hoặc buổi này không còn mở công khai.')

      // Đọc lại sau khi có khóa: ban quản trị có thể vừa hủy/đổi thời gian trong lúc người dùng điền form.
      const fresh = await tx.event.findUnique({ where: { id: event.id }, select: { questions: true, ...eventWindowSelect } })
      if (!fresh) throw notFound('Tụi mình không tìm thấy buổi này, hoặc buổi này không còn mở công khai.')
      ensureEventAcceptsGuests(fresh)

      // Kiểm trước khi tìm email trùng, để câu trả lời sai không thành cách dò email.
      const questions = fresh.questions as Question[]
      const { clean, issues } = attendee ? checkAnswers(questions, attendee.answers, null) : { clean: {}, issues: [] }
      if (issues.length > 0) throw new z.ZodError(issues)

      const registeredCount = await tx.eventRegistration.count({ where: { eventId: event.id, status: 'REGISTERED' } })

      const existing = await tx.eventRegistration.findUnique({
        where: { eventId_guestEmail: { eventId: event.id, guestEmail: email } },
      })
      // Đã có lượt REGISTERED: câu chung, không trả mã hay trạng thái của lượt cũ (QĐ-1).
      const full = fresh.capacity !== null && registeredCount >= fresh.capacity
      if (full || existing?.status === 'REGISTERED') throw conflict(duplicateMessage)

      const guest = {
        ...(contestant
          ? await contestantData(tx, event.id, contestant, existing)
          : {
              guestFullName: attendee!.fullName,
              guestPhone: attendee!.phoneNumber,
              guestKind: attendee!.guestKind,
              guestStudentId: attendee!.guestKind === 'UMT' ? attendee!.studentId : null,
              guestClass: attendee!.guestKind === 'UMT' ? (attendee!.className ?? null) : null,
              guestSchool: attendee!.guestKind === 'OTHER_SCHOOL' ? (attendee!.school ?? null) : null,
            }),
        answers: clean,
        registrationCode: publicCode(),
      } satisfies Prisma.EventRegistrationUncheckedUpdateInput
      const select = { registrationCode: true, ...guestSummarySelect } satisfies Prisma.EventRegistrationSelect
      // Từng hủy rồi giữ chỗ lại: dùng dòng cũ với thông tin vừa gõ, vì lời đồng ý mới là cho thông tin này. Mã phải mới, mã cũ
      // đã nằm trong email trước.
      const { registrationCode, ...seat } = existing
        ? await tx.eventRegistration.update({ where: { id: existing.id }, data: { ...guest, status: 'REGISTERED', cancelledAt: null, registeredAt: new Date() }, select })
        : await tx.eventRegistration.create({ data: { ...guest, eventId: event.id, guestEmail: email }, select })

      const { id } = seat
      const said = attendee ? guestConsent(attendee.guestKind, visibleQuestions(questions, null).length > 0) : CONTEST_CONSENT
      const subject = { subjectType: 'EVENT_REGISTRATION', subjectId: id } as const
      await recordConsent(tx, { ...subject, purpose: 'EVENT_REGISTRATION' }, { evidence: `Giữ ${said.keep}. Để ${said.purpose}. Xóa ${said.remove}.` })
      // Lời đồng ý thêm của lần giữ chỗ trước không kéo sang lần này.
      if (existing) for (const purpose of ['CONTACT_KEEP', 'EVENT_MEDIA', 'PUBLIC_NAME'] as const) await revokeConsent(tx, { ...subject, purpose })
      if (attendee?.keepContact) await recordConsent(tx, { ...subject, purpose: 'CONTACT_KEEP' }, { evidence: CONTACT_CONSENT })
      if (contestant?.allowPhoto) await recordConsent(tx, { ...subject, purpose: 'EVENT_MEDIA' }, { evidence: CONTEST_PHOTO_CONSENT })
      if (contestant?.publicName) await recordConsent(tx, { ...subject, purpose: 'PUBLIC_NAME' }, { evidence: CONTEST_NAME_CONSENT })
      await enqueueEmail(tx, {
        type: 'EVENT_REGISTRATION_CONFIRMED',
        to: email,
        refType: 'EVENT_REGISTRATION',
        refId: id,
      })
      return { registrationCode, ticket: await toGuestSummary(seat) }
    })
  } catch (error) {
    // Hai request cùng email gửi song song: ràng buộc duy nhất (sự kiện, email) chặn → cùng câu chung như trùng.
    if ((error as { code?: string }).code === 'P2002') throw conflict(duplicateMessage)
    throw error
  }
}

/** Thông tin đăng ký trả về cho khách (tra cứu và hủy): dữ liệu của chính người đó + tóm tắt sự kiện (BR-09). */
const guestSummarySelect = {
  id: true,
  guestStudentId: true,
  guestCohort: true,
  guestFaculty: true,
  guestPhone: true,
  judgeAccount: true,
  guestEmail: true,
  guestFullName: true,
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  cancelledAt: true,
  certificates: { where: { kind: { not: 'TENURE' }, revokedAt: null }, select: { code: true }, take: 1 },
  event: {
    select: {
      id: true,
      qualifierStartAt: true,
      qualifierEndAt: true,
      resultsPublishedAt: true,
      rulesFile: publicRulesSelect,
      slug: true,
      title: true,
      eventType: true,
      coverImageUrl: true,
      arriveAt: true,
      previousStartAt: true,
      noticeAt: true,
      postponedAt: true,
      groupUrl: true,
      guestCertificate: true,
      status: true,
      audience: true,
      startAt: true,
      endAt: true,
      location: true,
      onlineUrl: true,
      // Web dùng để ẩn nút hủy khi đã hết hạn hủy (BR-08)
      registrationClosesAt: true,
      cancelReason: true,
      department: { select: { name: true } },
    },
  },
} satisfies Prisma.EventRegistrationSelect

type GuestSummaryRow = Prisma.EventRegistrationGetPayload<{ select: typeof guestSummarySelect }>

/**
 * Nhóm Zalo và link họp chỉ dành cho người còn giữ chỗ ở buổi chưa xong; đang hoãn thì chưa có buổi nào để vào họp. Buổi đã rút
 * khỏi web khách hoặc về lại bản nháp thì với khách là đã hủy: không trả giờ, chỗ, link đang soạn cho người trong nhà.
 */
async function toGuestSummary(registration: GuestSummaryRow) {
  const { id, event, certificates, guestStudentId, guestCohort, guestFaculty, guestPhone, judgeAccount: account, ...registrationInfo } = registration
  const { id: eventId, department, groupUrl, onlineUrl, audience, qualifierStartAt, qualifierEndAt, resultsPublishedAt, rulesFile, noticeAt, ...eventInfo } = event
  const certificateCode = certificates[0]?.code ?? null
  if (audience !== 'PUBLIC' || event.status === 'DRAFT') {
    const hidden = { arriveAt: null, previousStartAt: null, postponedAt: null, startAt: null, endAt: null, location: null, registrationClosesAt: null, cancelReason: null }
    return { ...registrationInfo, contest: null, certificateCode, event: { ...eventInfo, ...hidden, status: 'CANCELLED' as const, groupUrl: null, onlineUrl: null, departmentName: null } }
  }
  const postponed = event.postponedAt !== null
  const seated = registration.status === 'REGISTERED' && event.status === 'PUBLISHED' && (postponed || event.endAt > new Date())
  const isContest = event.eventType === CONTEST_TYPE
  const result = isContest && registration.status === 'REGISTERED' ? await contestResultOf({ id: eventId, resultsPublishedAt }, id) : null
  return {
    ...registrationInfo,
    /** phần riêng của cuộc thi: thông tin sửa được, tài khoản máy chấm, và kết quả sau khi báo */
    contest: isContest
      ? {
          studentId: guestStudentId,
          cohort: guestCohort,
          faculty: guestFaculty,
          phoneNumber: guestPhone,
          judgeAccount: account,
          qualifierStartAt,
          qualifierEndAt,
          rulesFileId: publicRulesId(rulesFile),
          resultsOut: resultsPublishedAt !== null,
          result,
          publicName: result?.prize ? await hasActiveConsent({ subjectType: 'EVENT_REGISTRATION', subjectId: id, purpose: 'PUBLIC_NAME' }) : null,
        }
      : null,
    certificateCode,
    event: {
      ...eventInfo,
      // Người giữ chỗ sau khi đổi giờ chỉ biết giờ mới, nhắc giờ cũ chỉ thêm rối.
      previousStartAt: noticeAt && registration.registeredAt < noticeAt ? event.previousStartAt : null,
      groupUrl: seated ? groupUrl : null,
      onlineUrl: seated && !postponed ? onlineUrl : null,
      departmentName: department?.name ?? null,
    },
  }
}

/** Xem lại vé của khách; không khớp thì `null` để nơi gọi trả một câu chung cho cả đơn lẫn vé (SEC-05). */
export async function lookupGuestRegistration({ email, code }: { email: string; code: string }) {
  const registration = await db.eventRegistration.findUnique({ where: { registrationCode: code }, select: guestSummarySelect })
  return registration?.guestEmail === email ? toGuestSummary(registration) : null
}

const cancelWindowSelect = { status: true, postponedAt: true, endAt: true, registrationClosesAt: true, attendanceFinalizedAt: true } satisfies Prisma.EventSelect

/**
 * Còn tự hủy chỗ được không, chung cho khách và thành viên (BR-08): buổi còn công bố, chưa xong, chưa quá hạn hủy, chưa điểm danh.
 * Buổi đang hoãn thì ngày giờ và hạn cũ không còn nghĩa, nên lúc nào cũng trả chỗ được.
 */
function ensureCancellable(event: Prisma.EventGetPayload<{ select: typeof cancelWindowSelect }> | null, attendanceStatus: string, now = new Date()) {
  if (event?.status !== 'PUBLISHED') throw conflict('Buổi này đã kết thúc hoặc đã bị hủy rồi, nên không thể hủy đăng ký nữa.')
  if (attendanceStatus === 'PRESENT') throw conflict('Bạn đã điểm danh ở buổi này rồi, nên không hủy chỗ được nữa.')
  // Kết quả đã chốt chỉ Ban Chủ nhiệm sửa: hủy chỗ lúc này là tự xóa lượt vắng.
  if (event.attendanceFinalizedAt) throw conflict('Buổi này đã chốt điểm danh nên bạn không hủy chỗ được nữa.')
  if (event.postponedAt) return
  if (event.endAt < now) throw conflict('Buổi này đã diễn ra rồi, nên không hủy chỗ được nữa.')
  if (event.registrationClosesAt && event.registrationClosesAt < now) throw conflict('Đã hết thời hạn hủy chỗ. Nếu không đi được, bạn nhắn fanpage giúp tụi mình nhé.')
}

/**
 * Khách hủy đăng ký bằng email + mã (FLOW-14 bước 5, AC-09): chỉ khi sự kiện vẫn PUBLISHED và chưa
 * qua endAt (kèm hạn hủy riêng nếu có) — không cho hủy vô thời hạn khi registrationClosesAt để trống.
 * Hủy xong chỗ được trả lại (đếm chỗ chỉ tính REGISTERED), email xác nhận xếp hàng trong cùng
 * transaction (NTF-01), và trả về bản ghi vừa cập nhật để web hiển thị ngay mà không phải tra cứu lại.
 */
export async function cancelGuestRegistration(rawInput: unknown) {
  const input = lookupInput.parse(rawInput)

  return db.$transaction(async (tx) => {
    const registration = await tx.eventRegistration.findUnique({
      where: { registrationCode: input.code },
      select: { id: true, status: true, attendanceStatus: true, guestEmail: true, eventId: true },
    })
    if (!registration || registration.guestEmail !== input.email) throw notFound(LOOKUP_NOT_FOUND)

    // Cùng khóa sự kiện với lúc đăng ký: hủy và đăng ký mới không giành chỗ của nhau.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${registration.eventId} FOR UPDATE`

    if (registration.status === 'CANCELLED') throw conflict('Chỗ này đã được hủy trước đó rồi.')
    ensureCancellable(await tx.event.findUnique({ where: { id: registration.eventId }, select: cancelWindowSelect }), registration.attendanceStatus)

    // updateMany kèm điều kiện status để hai lượt hủy song song chỉ một lượt thắng.
    const { count } = await tx.eventRegistration.updateMany({
      where: { id: registration.id, registrationCode: input.code, status: 'REGISTERED' },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    })
    if (count === 0) throw conflict('Chỗ này đã được hủy trước đó rồi.')

    // Đọc bản ghi vừa cập nhật để trả về cho web; email xếp hàng sau cùng, SMTP lỗi không mất lượt hủy (BR-17).
    const updated = await tx.eventRegistration.findUniqueOrThrow({
      where: { id: registration.id },
      select: guestSummarySelect,
    })
    await enqueueEmail(tx, {
      type: 'EVENT_REGISTRATION_CANCELLED',
      to: input.email,
      refType: 'EVENT_REGISTRATION',
      refId: registration.id,
    })
    return toGuestSummary(updated)
  })
}

const contestUpdateInput = lookupInput.extend(contestantFields)

/** Thí sinh tự sửa thông tin bằng email và mã, tới hết hạn đăng ký. Email không đổi được vì là chìa khóa để xem lại. */
export async function updateContestRegistration(rawInput: unknown) {
  const { email, code, ...input } = contestUpdateInput.parse(rawInput)
  return db.$transaction(async (tx) => {
    const found = await tx.eventRegistration.findUnique({ where: { registrationCode: code }, select: { id: true, guestEmail: true, eventId: true, event: { select: { eventType: true } } } })
    if (!found || found.guestEmail !== email || found.event.eventType !== CONTEST_TYPE) throw notFound(LOOKUP_NOT_FOUND)
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${found.eventId} FOR UPDATE`

    const current = await tx.eventRegistration.findUniqueOrThrow({ where: { id: found.id }, select: { id: true, status: true, judgeAccount: true, event: { select: eventWindowSelect } } })
    if (current.status !== 'REGISTERED') throw conflict('Đăng ký này đã được hủy nên không sửa được nữa. Nếu muốn thi, bạn đăng ký lại nhé.')
    const { status, postponedAt, endAt, registrationClosesAt } = current.event
    const now = new Date()
    // Đang hoãn thì hạn cũ không còn nghĩa, như lúc hủy chỗ.
    if (status !== 'PUBLISHED' || (!postponedAt && (endAt < now || (registrationClosesAt && registrationClosesAt < now)))) {
      throw conflict('Đã hết hạn sửa thông tin. Nếu cần đổi, bạn nhắn fanpage để tụi mình sửa giúp nhé.')
    }
    const updated = await tx.eventRegistration.update({ where: { id: found.id }, data: await contestantData(tx, found.eventId, input, current), select: guestSummarySelect })
    return toGuestSummary(updated)
  })
}

const publicNameInput = lookupInput.extend({ publicName: z.boolean() })

/** Bạn thi cho hoặc thôi cho hiện tên ở trang cuộc thi, lúc nào cũng đổi được. */
export async function setContestPublicName(rawInput: unknown) {
  const { email, code, publicName } = publicNameInput.parse(rawInput)
  return db.$transaction(async (tx) => {
    const found = await tx.eventRegistration.findUnique({ where: { registrationCode: code }, select: { id: true, guestEmail: true, status: true, event: { select: { eventType: true } } } })
    if (!found || found.guestEmail !== email || found.event.eventType !== CONTEST_TYPE) throw notFound(LOOKUP_NOT_FOUND)
    if (found.status !== 'REGISTERED') throw conflict('Đăng ký này đã được hủy rồi.')
    const key = { subjectType: 'EVENT_REGISTRATION', subjectId: found.id, purpose: 'PUBLIC_NAME' } as const
    await revokeConsent(tx, key)
    if (publicName) await recordConsent(tx, key, { evidence: CONTEST_NAME_CONSENT })
    return { publicName }
  })
}

// ─── PORTAL: SỰ KIỆN CỦA THÀNH VIÊN (E5) ────────────────────────────────────

/**
 * Thông báo 404 của portal: không tồn tại và ngoài phạm vi được xem cùng một câu, để không lộ dữ liệu
 * người dùng không được biết là có tồn tại (docs/02 mục 12.4).
 */
export const PORTAL_EVENT_NOT_FOUND_MESSAGE = 'Tụi mình không tìm thấy buổi này, hoặc buổi này không mở cho tài khoản của bạn.'

/**
 * Sự kiện thành viên được xem (E5): `PUBLIC` và `CLUB` cho mọi thành viên, `DEPARTMENT` chỉ khi người
 * dùng thuộc ban quản lý sự kiện. Lọc ngay trong truy vấn (docs/02 mục 12.2); nháp và lưu trữ coi như
 * không tồn tại. `user.departmentId` là ban của thành viên (RP-01); BOARD không thuộc ban nào nên không
 * thấy sự kiện nội bộ ban khác ở portal — muốn quản lý thì dùng trang quản trị.
 */
export function memberVisibleWhere(user: AuthUser): Prisma.EventWhereInput {
  return {
    status: { in: ['PUBLISHED', 'CANCELLED', 'ENDED'] },
    OR: [
      { audience: 'PUBLIC' },
      { audience: 'CLUB' },
      // Sự kiện nội bộ trong ban: ban quản lý trùng ban của thành viên thì được xem
      ...(user.departmentId ? [{ audience: 'DEPARTMENT' as const, departmentId: user.departmentId }] : []),
    ],
  }
}

/** Buổi nội bộ không ghi số chỗ: ai trong ban hay trong CLB cũng tới được, khỏi giữ chỗ. */
export const needsNoSeat = (event: { audience: string; capacity: number | null }) => event.audience !== 'PUBLIC' && event.capacity === null

/** Kết quả đăng ký của thành viên: `alreadyRegistered` để web hiện đúng trạng thái đã có mà không tạo lượt mới (FLOW-14). */
export type MemberRegistrationResult = {
  status: 'REGISTERED'
  alreadyRegistered: boolean
  registeredAt: Date
  cancelledAt: Date | null
}

/**
 * Thành viên đăng ký sự kiện (E5, FLOW-14 luồng 1): đăng ký gắn tài khoản (userId), không cần nhập lại
 * thông tin. Cùng các kiểm tra với khách (E3): đúng trạng thái, trong cửa sổ đăng ký, còn chỗ — riêng
 * `allowGuestRegistration` KHÔNG áp dụng cho thành viên (EVT-02: nó chỉ chặn khách ngoài APC).
 * Đã đăng ký thì trả lại trạng thái hiện tại, không tạo bản ghi hay email mới (idempotent, QĐ-1).
 */
export async function registerMember(request: FastifyRequest, eventId: string): Promise<MemberRegistrationResult> {
  const user = currentUser(request)
  const event = await db.event.findFirst({
    where: { id: eventId, ...memberVisibleWhere(user) },
    select: { id: true, audience: true, ...eventWindowSelect },
  })
  if (!event) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)
  ensureEventOpenForRegistration(event)
  if (needsNoSeat(event)) throw conflict('Buổi này bạn không cần giữ chỗ, tới giờ bạn cứ đến nhé.')

  try {
    return await db.$transaction(async (tx) => {
      // Khóa dòng sự kiện như lúc khách đăng ký: đăng ký/hủy song song được xử lý tuần tự rồi mới đếm chỗ (BR-08).
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${event.id} FOR UPDATE`
      if (locked.length === 0) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)

      // Đọc lại sau khi có khóa: ban quản trị có thể vừa hủy/đổi thời gian trong lúc người dùng mở trang.
      const fresh = await tx.event.findUnique({ where: { id: event.id }, select: eventWindowSelect })
      if (!fresh) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)
      ensureEventOpenForRegistration(fresh)

      const registeredCount = await tx.eventRegistration.count({ where: { eventId: event.id, status: 'REGISTERED' } })
      const existing = await tx.eventRegistration.findUnique({
        where: { eventId_userId: { eventId: event.id, userId: user.id } },
      })

      // Idempotent: còn đăng ký hiệu lực thì trả lại trạng thái, không tạo bản ghi hay email mới (FLOW-14).
      if (existing && existing.status === 'REGISTERED') {
        return {
          status: 'REGISTERED',
          alreadyRegistered: true,
          registeredAt: existing.registeredAt,
          cancelledAt: existing.cancelledAt,
        }
      }
      if (fresh.capacity !== null && registeredCount >= fresh.capacity) throw conflict('Buổi này vừa hết chỗ rồi. Khi có bạn hủy, tụi mình sẽ mở lại chỗ nên bạn ghé xem lại nhé.')

      let registrationId: string
      let registeredAt: Date
      if (existing) {
        // Từng hủy rồi đăng ký lại: kích hoạt lại dòng cũ như khách (E3) và cấp mã mới — mã cũ đã nằm trong email cũ.
        const updated = await tx.eventRegistration.update({
          where: { id: existing.id },
          data: { status: 'REGISTERED', cancelledAt: null, registeredAt: new Date(), registrationCode: publicCode(), busyReason: null, busyNote: null, busyAt: null },
        })
        registrationId = updated.id
        registeredAt = updated.registeredAt
      } else {
        const created = await tx.eventRegistration.create({
          data: { eventId: event.id, userId: user.id, registrationCode: publicCode() },
        })
        registrationId = created.id
        registeredAt = created.registeredAt
      }

      // Email xác nhận xếp hàng trong cùng transaction (NTF-01); SMTP lỗi thì thử lại, đăng ký vẫn giữ (BR-17).
      const recipient = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } })
      await enqueueEmail(tx, {
        type: 'EVENT_REGISTRATION_CONFIRMED_MEMBER',
        to: recipient.email,
        refType: 'EVENT_REGISTRATION',
        refId: registrationId,
      })

      return { status: 'REGISTERED', alreadyRegistered: false, registeredAt, cancelledAt: null }
    })
  } catch (error) {
    // Hai request cùng người gửi song song: ràng buộc duy nhất (sự kiện, userId) chặn — request thắng
    // tạo đăng ký, request còn lại đọc lại dòng đã có và trả trạng thái như lượt idempotent.
    if ((error as { code?: string }).code === 'P2002') {
      const existing = await db.eventRegistration.findUnique({
        where: { eventId_userId: { eventId, userId: user.id } },
      })
      if (existing && existing.status === 'REGISTERED') {
        return {
          status: 'REGISTERED',
          alreadyRegistered: true,
          registeredAt: existing.registeredAt,
          cancelledAt: existing.cancelledAt,
        }
      }
    }
    throw error
  }
}

/** Kết quả hủy đăng ký của thành viên (AC-09): trả về để web hiển thị ngay, không phải tải lại trang. */
export type MemberCancellationResult = {
  status: 'CANCELLED'
  cancelledAt: Date
}

/**
 * Thành viên hủy đăng ký (E5, FLOW-14 bước 5, AC-09): chỉ được hủy đến hết `registrationClosesAt`
 * (hoặc đến hết thời gian diễn ra nếu không đặt hạn riêng — cùng phép kiểm với khách, BR-08). Hủy
 * xong chỗ được trả lại (đếm chỗ chỉ tính REGISTERED) và email xác nhận hủy xếp hàng trong cùng
 * transaction (BR-17).
 */
export async function cancelMemberRegistration(request: FastifyRequest, eventId: string): Promise<MemberCancellationResult> {
  const user = currentUser(request)

  return db.$transaction(async (tx) => {
    // Kiểm phạm vi xem trước: sự kiện không tồn tại hoặc ngoài phạm vi cùng trả 404 (docs/02 mục 12.4).
    const visible = await tx.event.findFirst({ where: { id: eventId, ...memberVisibleWhere(user) }, select: { id: true } })
    if (!visible) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)

    // Cùng khóa sự kiện với lúc đăng ký: hủy và đăng ký mới không giành chỗ của nhau.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`

    const event = await tx.event.findUnique({ where: { id: eventId }, select: cancelWindowSelect })
    if (!event) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)

    const registration = await tx.eventRegistration.findUnique({
      where: { eventId_userId: { eventId, userId: user.id } },
    })
    if (!registration || registration.status === 'CANCELLED') throw conflict('Bạn chưa giữ chỗ ở buổi này.')
    ensureCancellable(event, registration.attendanceStatus)

    // updateMany kèm điều kiện trạng thái: hai lượt hủy song song chỉ một lượt thắng.
    const cancelledAt = new Date()
    const { count } = await tx.eventRegistration.updateMany({
      where: { id: registration.id, status: 'REGISTERED' },
      data: { status: 'CANCELLED', cancelledAt },
    })
    if (count === 0) throw conflict('Chỗ này đã được hủy trước đó rồi.')

    // Email xếp hàng sau cùng: SMTP lỗi không mất lượt hủy (BR-17).
    const recipient = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } })
    await enqueueEmail(tx, {
      type: 'EVENT_REGISTRATION_CANCELLED_MEMBER',
      to: recipient.email,
      refType: 'EVENT_REGISTRATION',
      refId: registration.id,
    })

    return { status: 'CANCELLED', cancelledAt }
  })
}

// ─── TÁC VỤ NỀN ──────────────────────────────────────────────────────────────

/**
 * Tác vụ 'event-end' (E2): chuyển sự kiện PUBLISHED đã qua endAt sang ENDED (docs/01 §9.2)
 * để về sau lưu trữ được. Chạy qua startJob trong server.ts; test gọi thẳng hàm này.
 * Ghi một dòng audit gộp theo lượt chạy bằng định danh dịch vụ, không dùng tài khoản cá nhân.
 */
export async function endPastEvents(log: FastifyBaseLogger) {
  const result = await db.event.updateMany({
    // Buổi đang hoãn chưa diễn ra, chờ đặt ngày mới.
    where: { status: 'PUBLISHED', postponedAt: null, endAt: { lt: new Date() } },
    data: { status: 'ENDED' },
  })

  if (result.count > 0) {
    await audit(
      { service: 'event-end' },
      {
        action: AUDIT_ACTIONS.EVENT_END,
        targetType: 'EVENT',
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { count: result.count },
      },
    )
    log.info({ count: result.count }, 'Đã chuyển sự kiện quá endAt sang ENDED')
  }

  return { ended: result.count }
}

// ─── QUẢN TRỊ (E4) ──────────────────────────────────────────────────────────

// Dữ liệu phụ thuộc database mà sai (sức chứa, ban đã lưu trữ…): vẫn trả 422 dạng
// { error: 'validation', message } như lỗi Zod (docs/03 mục 14, FLOW-15 bước 3).
export const invalidInput = (message: string) => new AppError(422, 'validation', message)

/**
 * Chuỗi thời gian ISO 8601 **kèm múi giờ** (Z hoặc ±hh:mm), đổi thành Date. Thay cho `z.coerce.date()`
 * từng nhận mọi thứ JS Date hiểu được: "5" thành mốc lịch sử, thiếu múi giờ thì tùy máy chủ đoán (BR-14).
 */
const isoDateTime = z
  .string()
  .datetime({ offset: true, message: 'Ngày giờ này chưa đúng, bạn chọn lại giúp tụi mình nhé.' })
  .transform((value) => new Date(value))

/**
 * Ảnh bìa chỉ nhận tệp đã tải lên qua module files, theo đúng đường dẫn công khai `/api/public/files/<mã tệp>`
 * (component FileUpload của web sinh đúng dạng này). Chặn URL ngoài và payload như `javascript:` (XSS)
 * vì web render thẳng giá trị này vào `src` của ảnh.
 */
const coverImageUrl = z
  .string()
  .trim()
  .regex(/^\/api\/public\/files\/[A-Za-z0-9]+$/, 'Tụi mình không dùng được ảnh bìa này, bạn tải ảnh khác lên giúp nhé.')

/** FLOW-18: chỉ nhận link http/https. */
export const httpUrl = (message: string) =>
  z
    .string()
    .trim()
    .max(2000)
    .regex(/^https?:\/\/\S+$/, message)
    .nullish()

/** Đơn vị đồng hành in trên trang của buổi. */
const partnerSchema = z.object({
  name: z.string().trim().min(1, 'Bạn điền tên đơn vị giúp tụi mình nhé.').max(100),
  contribution: optionalText(200),
  url: httpUrl('Link của đơn vị cần bắt đầu bằng http:// hoặc https://.'),
  logoUrl: coverImageUrl.nullish(),
})

/**
 * Các trường nội dung quản lý sửa được (EVT-02, EVT-03) — không có trường trạng thái.
 * Kiểm chéo thời gian gắn ở `eventCreateSchema`, dùng chung cho tạo và cho sửa (trên dữ liệu đã gộp).
 */
const eventBaseSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(20000),
  eventType: z.string().trim().min(1).max(50),
  audience: z.enum(['PUBLIC', 'CLUB', 'DEPARTMENT']),
  coverImageUrl: coverImageUrl.nullish(),
  location: z.string().trim().max(200).nullish(),
  onlineUrl: httpUrl('Link trực tuyến cần bắt đầu bằng http:// hoặc https://.'),
  contactPoint: z.string().trim().max(200).nullish(),
  departmentId: z.string().min(1).nullish(), // ban QUẢN LÝ sự kiện, không phải đối tượng tham gia (EVT-02)
  startAt: isoDateTime,
  endAt: isoDateTime,
  registrationOpensAt: isoDateTime.nullish(),
  registrationClosesAt: isoDateTime.nullish(),
  // null = không giới hạn; chặn trần vô lý (số 2 tỷ khiến đếm chỗ và UI thất thường)
  capacity: z.number().int().min(1).max(1_000_000).nullish(),
  allowGuestRegistration: z.boolean(),

  summary: optionalText(300),
  agenda: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  speaker: optionalText(200),
  speakerNote: optionalText(500),
  arriveAt: isoDateTime.nullish(),
  bringNote: optionalText(300),
  mapUrl: httpUrl('Link bản đồ cần bắt đầu bằng http:// hoặc https://.'),
  groupUrl: httpUrl('Link nhóm cần bắt đầu bằng http:// hoặc https://.'),
  partner: partnerSchema.nullish(),
  seriesName: optionalText(100),
  questions: QuestionsSchema.optional(),
  surveyEnabled: z.boolean().optional(),
  guestCertificate: z.boolean().optional(),

  // Cuộc thi: startAt, endAt là chung kết
  qualifierStartAt: isoDateTime.nullish(),
  qualifierEndAt: isoDateTime.nullish(),
  teamSize: z.number().int().min(2, 'Mỗi đội cần từ 2 bạn trở lên.').max(10, 'Mỗi đội tối đa 10 bạn.').nullish(),
  rulesFileId: z.string().min(1).max(64).nullish(),
})

const DATE_FIELDS = ['startAt', 'endAt', 'registrationOpensAt', 'registrationClosesAt', 'arriveAt', 'qualifierStartAt', 'qualifierEndAt'] as const

export const eventCreateSchema = eventBaseSchema
  .extend({
    audience: eventBaseSchema.shape.audience.default('PUBLIC'),
    allowGuestRegistration: eventBaseSchema.shape.allowGuestRegistration.default(false),
  })
  .superRefine((data, ctx) => {
    // Zod 4 vẫn chạy superRefine với dữ liệu thô khi một trường thời gian sai định dạng (lỗi định dạng
    // đã được báo ở từng trường): bỏ qua kiểm chéo trong lượt đó, không `.getTime()` trên chuỗi.
    if (!DATE_FIELDS.map((field) => data[field]).every((value) => value === null || value === undefined || value instanceof Date)) return
    if (data.endAt.getTime() <= data.startAt.getTime()) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'Giờ kết thúc cần sau giờ bắt đầu.' })
    }
    if (
      data.registrationOpensAt &&
      data.registrationClosesAt &&
      data.registrationClosesAt.getTime() <= data.registrationOpensAt.getTime()
    ) {
      ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: 'Giờ ngừng nhận giữ chỗ cần sau giờ mở giữ chỗ.' })
    }
    if (data.registrationClosesAt && data.registrationClosesAt.getTime() > data.endAt.getTime()) {
      ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: 'Giờ ngừng nhận giữ chỗ cần trước hoặc đúng giờ buổi kết thúc.' })
    }
    if (data.arriveAt && data.arriveAt > data.startAt) {
      ctx.addIssue({ code: 'custom', path: ['arriveAt'], message: 'Giờ có mặt cần trước hoặc đúng giờ bắt đầu.' })
    }
    if (!data.qualifierStartAt !== !data.qualifierEndAt) {
      ctx.addIssue({ code: 'custom', path: [data.qualifierStartAt ? 'qualifierEndAt' : 'qualifierStartAt'], message: 'Vòng sơ loại cần đủ giờ bắt đầu và giờ kết thúc.' })
    } else if (data.qualifierStartAt && data.qualifierEndAt) {
      if (data.qualifierEndAt <= data.qualifierStartAt) {
        ctx.addIssue({ code: 'custom', path: ['qualifierEndAt'], message: 'Giờ kết thúc sơ loại cần sau giờ bắt đầu.' })
      } else if (data.qualifierEndAt > data.startAt) {
        ctx.addIssue({ code: 'custom', path: ['qualifierEndAt'], message: 'Vòng sơ loại cần xong trước khi chung kết bắt đầu.' })
      }
    }
    if (data.audience !== 'PUBLIC' && data.allowGuestRegistration) {
      // EVT-02: cho phép khách chỉ áp dụng khi sự kiện công khai
      ctx.addIssue({ code: 'custom', path: ['allowGuestRegistration'], message: 'Khách chỉ giữ chỗ được ở buổi công khai. Bạn đổi buổi này sang công khai, hoặc tắt phần cho khách giữ chỗ nhé.' })
    }
  })

/** PATCH: kiểm từng trường; kiểm chéo thời gian làm sau khi gộp với dữ liệu hiện có trong `updateEvent`. */
export const eventUpdateSchema = eventBaseSchema.partial().extend({
  /** bản đang mở trên màn hình; người khác đã lưu bản mới hơn thì 409 thay vì ghi đè */
  updatedAt: isoDateTime,
  /** buổi đang hoãn mà vẫn diễn ra theo lịch cũ */
  reopen: z.literal(true).optional(),
})

export const cancelEventSchema = z.object({
  // EVT-09: hủy bắt buộc lý do, hiển thị trên trang công khai
  reason: z.string().trim().min(1).max(500),
})

const EVENT_VIEWS = ['upcoming', 'draft', 'done', 'cancelled', 'archived'] as const
type EventView = (typeof EVENT_VIEWS)[number]

export const adminEventListQuery = pageQuery.extend({
  status: z.enum(['DRAFT', 'PUBLISHED', 'CANCELLED', 'ENDED', 'ARCHIVED']).optional(),
  audience: z.enum(['PUBLIC', 'CLUB', 'DEPARTMENT']).optional(),
  departmentId: z.string().min(1).optional(),
  type: z.string().trim().min(1).max(50).optional(),
  /** bốn mục của trang danh sách; buổi đã công bố mà qua giờ kết thúc thì tính là đã xong, trừ khi đang hoãn */
  view: z.enum(EVENT_VIEWS).optional(),
  /** tìm theo tên sự kiện */
  q: z.string().trim().max(100).optional(),
  /** năm học: 2026 là 2026-2027 */
  year: z.coerce.number().int().min(2000).max(2100).optional(),
})

/** Trường trả ra cho trang quản trị: đủ thông tin quản lý + số đăng ký còn hiệu lực (FLOW-15 cần để hộp xác nhận). */
export const adminEventSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  coverImageUrl: true,
  eventType: true,
  status: true,
  audience: true,
  departmentId: true,
  department: { select: { id: true, name: true, code: true } },
  contactPoint: true,
  createdById: true,
  createdBy: { select: { id: true, fullName: true } },
  location: true,
  onlineUrl: true,
  startAt: true,
  endAt: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  capacity: true,
  allowGuestRegistration: true,
  cancelReason: true,
  summary: true,
  agenda: true,
  speaker: true,
  speakerNote: true,
  arriveAt: true,
  bringNote: true,
  mapUrl: true,
  groupUrl: true,
  partner: true,
  seriesName: true,
  questions: true,
  surveyEnabled: true,
  guestCertificate: true,
  publishRequestedAt: true,
  postponedAt: true,
  postponeReason: true,
  cancelledAt: true,
  previousStartAt: true,
  noticeAt: true,
  qualifierStartAt: true,
  qualifierEndAt: true,
  teamSize: true,
  rulesFile: { select: { id: true, originalName: true } },
  // Chốt điểm danh (E6): web khóa ô sửa và hiện người chốt theo hai trường này
  attendanceFinalizedAt: true,
  attendanceFinalizedBy: { select: { id: true, fullName: true } },
  createdAt: true,
  updatedAt: true,
  _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
} satisfies Prisma.EventSelect

type AdminEventRow = Prisma.EventGetPayload<{ select: typeof adminEventSelect }>

export function toAdminEvent(event: AdminEventRow) {
  const { _count, ...rest } = event
  // Buổi khỏi giữ chỗ: dòng có sẵn là lời báo bận hay lượt điểm danh, không phải người giữ chỗ.
  return { ...rest, registeredCount: needsNoSeat(event) ? 0 : _count.registrations }
}

/** Trường của một dòng ở trang danh sách, không kéo mô tả và câu hỏi. */
const adminEventRowSelect = {
  id: true,
  title: true,
  eventType: true,
  status: true,
  audience: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  location: true,
  onlineUrl: true,
  startAt: true,
  endAt: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  capacity: true,
  cancelReason: true,
  cancelledAt: true,
  postponedAt: true,
  publishRequestedAt: true,
  qualifierStartAt: true,
  attendanceFinalizedAt: true,
  papers: { select: { kind: true, status: true } },
  _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
} satisfies Prisma.EventSelect

/** Giấy phải có với trường; buổi nội bộ thì không cần. */
const REQUIRED_PAPERS: EventPaperKind[] = ['PLAN', 'PROPOSAL', 'REPORT']

/** Các ban người gọi đang quản lý (dòng DEPARTMENT_MANAGER trong user_roles, đã lọc ACTIVE ở loadAuthUser). */
function managedDepartmentIds(user: AuthUser): string[] {
  return user.roles.flatMap((grant) =>
    grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId !== null ? [grant.departmentId] : [],
  )
}

/** Ban đã lưu trữ không nhận sự kiện mới (ORG-06); ban phải tồn tại. */
export async function assertDepartmentAcceptsEvents(tx: Prisma.TransactionClient | PrismaClient, departmentId: string) {
  const department = await tx.department.findUnique({ where: { id: departmentId }, select: { status: true } })
  if (!department) throw invalidInput('Tụi mình không tìm thấy ban này. Bạn chọn lại ban phụ trách giúp nhé.')
  if (department.status === 'ARCHIVED') throw invalidInput('Ban này đã lưu trữ nên không nhận buổi mới. Bạn chọn ban khác giúp nhé.')
}

/**
 * Slug đè lên trang tĩnh của web dưới `/events/*` (apps/web/src/routes.tsx, Sitemap §15.1): web khớp
 * route tĩnh trước route động `/events/:slug`, nên sự kiện có slug này sẽ không bao giờ mở được trang chi tiết.
 */
const RESERVED_SLUGS = ['registration-lookup']

/** Slug từ tiêu đề; trùng hoặc trùng trang tĩnh của web thì thêm hậu tố ngẫu nhiên (lib/ids.ts). */
export function uniqueSlug(title: string, client: Prisma.TransactionClient | PrismaClient = db) {
  return buildUniqueSlug(
    slugify(title) || 'su-kien',
    async (candidate) => RESERVED_SLUGS.includes(candidate) || (await client.event.count({ where: { slug: candidate } })) > 0,
  )
}

// ─── QUẢN TRỊ: ĐỌC ──────────────────────────────────────────────────────────

/**
 * Danh sách sự kiện cho trang quản trị (E4): BOARD thấy toàn CLB, DEPARTMENT_MANAGER chỉ các ban
 * mình quản lý (lọc ngay ở database theo docs/02 mục 12.2). Lọc thêm theo trạng thái, đối tượng, ban.
 * Các điều kiện gộp bằng AND: `?departmentId=` do người gọi truyền phải nằm TRONG phạm vi được xem,
 * không được đè lên bộ lọc phạm vi (spread đè lên sẽ lộ sự kiện ban khác qua tham số truy vấn).
 */
export async function listAdminEvents(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = adminEventListQuery.parse(rawQuery)
  const now = new Date()
  // Buổi gắn kế hoạch năm thì theo năm của kế hoạch, còn lại theo ngày diễn ra.
  const inYear = (year: number): Prisma.EventWhereInput => {
    const { from, to } = schoolYearRange(year)
    return { OR: [{ yearProgram: { year } }, { yearProgram: null, startAt: { gte: from, lt: to } }] }
  }
  const filter: Prisma.EventWhereInput = {
    AND: [
      departmentScope(user),
      ...(query.audience ? [{ audience: query.audience }] : []),
      ...(query.departmentId ? [{ departmentId: query.departmentId }] : []),
      ...(query.type ? [{ eventType: query.type }] : []),
      ...(query.q ? [{ id: { in: await idsWith(Prisma.sql`events t`, Prisma.sql`t.title`, query.q) } }] : []),
      ...(query.year === undefined ? [] : [inYear(query.year)]),
    ],
  }
  const upcoming: Prisma.EventWhereInput = { status: 'PUBLISHED', OR: [{ endAt: { gte: now } }, { postponedAt: { not: null } }] }
  // Không chọn năm thì Sắp tới và Nháp gồm mọi năm, vì tháng 8 đã phải thấy buổi của tháng 9; mục đã qua lấy năm học này.
  const past = inYear(query.year ?? schoolYearOf(now))
  const views = {
    upcoming,
    draft: { status: 'DRAFT' },
    done: { AND: [past, { OR: [{ status: 'ENDED' }, { status: 'PUBLISHED', endAt: { lt: now }, postponedAt: null }] }] },
    cancelled: { AND: [past, { status: 'CANCELLED' }] },
    archived: { AND: [past, { status: 'ARCHIVED' }] },
  } satisfies Record<EventView, Prisma.EventWhereInput>
  const where: Prisma.EventWhereInput = {
    AND: [filter, ...(query.status ? [{ status: query.status }] : []), ...(query.view ? [views[query.view]] : [])],
  }
  // Sắp tới (kể cả đang diễn ra) lên trước, gần nhất ở trên; đã qua xuống sau, mới nhất ở trên.
  const [result, viewCounts, members] = await Promise.all([
    pageOfGroups(
      query,
      // Mục Nháp: buổi chờ Ban Chủ nhiệm duyệt đứng trước.
      (query.view === 'draft' ? [{ publishRequestedAt: { not: null } }, { publishRequestedAt: null }] : [{}]).flatMap((group: Prisma.EventWhereInput) => [
        { where: { AND: [where, group, { endAt: { gte: now } }] }, direction: 'asc' as const },
        { where: { AND: [where, group, { endAt: { lt: now } }] }, direction: 'desc' as const },
      ]),
      adminEventRowSelect,
    ),
    // Số trên các viên lọc: theo mọi bộ lọc khác, trừ chính mục đang chọn.
    Promise.all(EVENT_VIEWS.map(async (view) => [view, await db.event.count({ where: { AND: [filter, views[view]] } })] as const)),
    // Buổi khỏi giữ chỗ hiện số bạn trong ban hoặc cả CLB.
    db.user.groupBy({ by: ['departmentId'], where: { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } }, _count: true }),
  ])
  const items = result.items.map(({ papers, _count, onlineUrl, ...event }) => ({
    ...event,
    isOnline: onlineUrl !== null,
    registeredCount: _count.registrations,
    missingPapers: event.audience === 'PUBLIC' ? REQUIRED_PAPERS.filter((kind) => !papers.some((paper) => paper.kind === kind && paper.status !== 'RETURNED')) : [],
    expectedCount: needsNoSeat(event)
      ? members.filter((group) => event.audience === 'CLUB' || group.departmentId === event.departmentId).reduce((sum, group) => sum + group._count, 0)
      : null,
  }))
  return { ...result, items, viewCounts: Object.fromEntries(viewCounts) as Record<EventView, number> }
}

/** Chi tiết sự kiện cho trang quản trị. Phạm vi ban đã chặn ở route qua requireScope (404 nếu ngoài ban). */
export async function getAdminEvent(id: string) {
  const event = await db.event.findUnique({
    where: { id },
    select: { ...adminEventSelect, papers: { orderBy: { statusDate: 'desc' }, select: { kind: true, status: true, statusDate: true, note: true } } },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const { papers, ...rest } = event
  return {
    ...toAdminEvent(rest),
    /** cho trang xem trước, đúng như khách thấy */
    organizers: await publicOrganizers(id),
    returnedPapers: papers.filter((paper) => paper.status === 'RETURNED').map(({ kind, statusDate, note }) => ({ kind, statusDate, note })),
    /** tờ trình tới đâu, để hỏi lại trước khi công bố; null là chưa nộp */
    proposalStatus: papers.find((paper) => paper.kind === 'PROPOSAL')?.status ?? null,
    pendingNotices: event.noticeAt ? await db.eventRegistration.count({ where: guestsToNotify(id, event.noticeAt) }) : 0,
    lastChange: event.noticeAt ? await lastChange(id) : null,
  }
}

/** Lần đổi lịch gần nhất đổi những gì, để tin nhắn cho khách nói đúng việc. */
async function lastChange(id: string): Promise<ScheduleChange | null> {
  const change = await scheduleChange(id)
  return change && { startAt: change.startAt, endAt: change.endAt, place: change.place, link: change.link, qualifier: change.qualifier }
}

/** Khách giữ chỗ từ trước lần đổi giờ, hoãn, hủy gần nhất; ai giữ chỗ sau đó thì đã thấy thông tin mới. */
export const guestsBefore = (eventId: string, noticeAt: Date): Prisma.EventRegistrationWhereInput => ({
  eventId,
  status: 'REGISTERED',
  userId: null,
  registeredAt: { lt: noticeAt },
})
const guestsToNotify = (eventId: string, noticeAt: Date): Prisma.EventRegistrationWhereInput => ({
  ...guestsBefore(eventId, noticeAt),
  OR: [{ notifiedAt: null }, { notifiedAt: { lt: noticeAt } }],
})

// ─── QUẢN TRỊ: TẠO / SỬA ────────────────────────────────────────────────────

/**
 * Tạo sự kiện mới, luôn ở trạng thái DRAFT (FLOW-15 bước 1).
 * EVT-02: `departmentId` là ban quản lý — quản lý ban tự gán ban mình, không chọn ban khác;
 * BOARD được chọn ban ACTIVE nào hoặc bỏ trống (sự kiện toàn CLB không thuộc ban, chỉ BOARD xem được).
 */
export async function createEvent(request: FastifyRequest, rawBody: unknown, link: Pick<Prisma.EventUncheckedCreateInput, 'yearProgram'> = {}) {
  const user = currentUser(request)
  const input = eventCreateSchema.parse(rawBody)

  let departmentId: string | null = null
  if (hasRole(user, 'BOARD')) {
    if (input.departmentId) {
      await assertDepartmentAcceptsEvents(db, input.departmentId)
      departmentId = input.departmentId
    }
  } else {
    // Quyền theo ban dùng hàm chung của rbac (không tự so sánh danh sách ban quản lý riêng).
    if (input.departmentId && !canAccessDepartment(user, input.departmentId)) {
      throw forbidden('Bạn chỉ tạo được buổi cho ban mình đang phụ trách. Bạn chọn lại ban giúp nhé.')
    }
    const managed = managedDepartmentIds(user)
    if (!input.departmentId && managed.length > 1) {
      throw invalidInput('Bạn đang phụ trách nhiều ban, nên bạn chọn giúp buổi này thuộc ban nào nhé.')
    }
    const assigned = input.departmentId ?? managed[0]
    if (!assigned) throw forbidden('Bạn chưa phụ trách ban nào nên chưa tạo được buổi. Bạn nhắn Ban Chủ nhiệm giúp nhé.')
    await assertDepartmentAcceptsEvents(db, assigned)
    departmentId = assigned
  }

  if (input.rulesFileId) await assertRulesFile(db, user.id, input.rulesFileId)
  const event = await db.event.create({
    data: { ...input, ...jsonPartner(input.partner), slug: await uniqueSlug(input.title), status: 'DRAFT', departmentId, createdById: user.id, ...link } as Prisma.EventUncheckedCreateInput,
    select: adminEventSelect,
  })
  return toAdminEvent(event)
}

/** Cột JSON không nhận null của JavaScript. */
const jsonPartner = (partner: object | null | undefined) => (partner === null ? { partner: Prisma.DbNull } : {})

/** Thể lệ phải là tệp PDF do chính người gọi vừa tải lên và đã quét xong. */
async function assertRulesFile(client: Prisma.TransactionClient | PrismaClient, userId: string, fileId: string) {
  const file = await client.storedFile.findFirst({ where: { id: fileId, purpose: 'EVENT_RULES', uploadedById: userId }, select: { scanStatus: true } })
  if (!file) throw invalidInput('Tụi mình không tìm thấy tệp thể lệ này. Bạn tải lại giúp nhé.')
  if (file.scanStatus !== 'CLEAN') throw invalidInput('Tệp thể lệ đang được kiểm tra, bạn đợi một phút rồi lưu lại nhé.')
}

/** Email của các bạn đang giữ chỗ: thành viên lấy từ tài khoản, khách lấy từ lượt giữ chỗ; trùng email chỉ tính một lần. */
async function seatHolders(tx: Prisma.TransactionClient, eventId: string) {
  const rows = await tx.eventRegistration.findMany({
    where: { eventId, status: 'REGISTERED' },
    select: { id: true, guestEmail: true, user: { select: { email: true } } },
  })
  const holders = new Map<string, string>()
  for (const row of rows) {
    const email = row.user?.email ?? row.guestEmail
    if (email && !holders.has(email)) holders.set(email, row.id)
  }
  return [...holders].map(([to, registrationId]) => ({ to, registrationId }))
}

/** Xếp thư báo hủy cho mọi bạn đang giữ chỗ, trả số thư. Chỉ truyền tham chiếu, không truyền mã hay nội dung (FLOW-26, OPS-11). */
async function mailCancelled(tx: Prisma.TransactionClient, eventId: string, departmentId: string | null) {
  const holders = await seatHolders(tx, eventId)
  await enqueueEmails(tx, holders.map(({ to }) => ({ to, type: 'EVENT_CANCELLED', refType: 'EVENT', refId: eventId, departmentId: departmentId ?? undefined })))
  return holders.length
}

/** Xếp thư báo lịch mới. Bạn nào còn thư báo lịch chưa kịp đi thì thôi, vì thư đó kể gộp mọi thay đổi tới lúc gửi. */
async function mailRescheduled(tx: Prisma.TransactionClient, eventId: string, departmentId: string | null) {
  const holders = await seatHolders(tx, eventId)
  const type = 'EVENT_RESCHEDULED' as const
  const refType = 'EVENT_REGISTRATION'
  // Khóa các dòng đang chờ để worker chừa lại tới khi lưu xong, không soạn thư theo lịch cũ ngay lúc này.
  const waiting = await tx.$queryRaw<{ refId: string }[]>`
    SELECT "refId" FROM notification_deliveries
    WHERE type = ${type} AND "refType" = ${refType} AND "refId" = ANY(${holders.map(({ registrationId }) => registrationId)}) AND status IN ('PENDING', 'RETRY')
    FOR UPDATE`
  const skip = new Set(waiting.map(({ refId }) => refId))
  await enqueueEmails(tx, holders.filter(({ registrationId }) => !skip.has(registrationId)).map(({ to, registrationId }) => ({ to, type, refType, refId: registrationId, departmentId: departmentId ?? undefined })))
}

/** Thành viên được mời tới buổi khỏi giữ chỗ: người đang sinh hoạt, buổi trong ban thì chỉ ban đó. */
export const expectedWhere = (event: { audience: string; departmentId: string | null }): Prisma.UserWhereInput => ({
  memberStatus: 'ACTIVE',
  status: { not: 'INACTIVE' },
  ...(event.audience === 'DEPARTMENT' ? { departmentId: event.departmentId } : {}),
})

/** Báo ở chuông cho thành viên đang giữ chỗ; buổi khỏi giữ chỗ thì cho mọi người được mời. */
export async function notifyMembers(tx: Prisma.TransactionClient, type: 'EVENT_TIME_CHANGED' | 'EVENT_CANCELLED', eventId: string, actorId: string) {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { audience: true, capacity: true, departmentId: true } })
  const userIds = needsNoSeat(event)
    ? (await tx.user.findMany({ where: expectedWhere(event), select: { id: true } })).map(({ id }) => id)
    : (await tx.eventRegistration.findMany({ where: { eventId, status: 'REGISTERED', userId: { not: null } }, select: { userId: true } })).map(({ userId }) => userId)
  await notify(tx, { type, refId: eventId, userIds, actorId })
}

/**
 * Sửa nội dung sự kiện (FLOW-15): chỉ DRAFT và PUBLISHED sửa được; đã hủy, đã kết thúc, đã lưu trữ
 * là chốt hạ. Kiểm chéo thời gian trên dữ liệu SAU khi gộp (vd PATCH riêng startAt vẫn phải trước
 * endAt đang có); sức chứa không được nhỏ hơn số người đã đăng ký. Đổi đối tượng sang CLUB/PUBLIC
 * chỉ BOARD (chống leo thang quyền công bố qua PATCH) — form gửi lại đối tượng hiện có thì không chặn.
 * Khóa dòng sự kiện `FOR UPDATE` trước khi đếm chỗ để không đua với đăng ký của khách; hạ sự kiện
 * khỏi PUBLIC thì chạy luồng email báo hủy cho người còn đăng ký (NTF-01) và ghi audit.
 */
export async function updateEvent(request: FastifyRequest, id: string, rawBody: unknown) {
  const user = currentUser(request)
  const { updatedAt, reopen, ...patch } = eventUpdateSchema.parse(rawBody)

  return db.$transaction(async (tx) => {
    // Khóa dòng sự kiện trước khi đọc (như registerGuest): đếm chỗ dưới đây phải tuần tự với
    // đăng ký/hủy của khách (cùng khóa dòng này) nếu không hai bên đếm chéo lúc vừa có người
    // đăng ký song song sẽ vượt sức chứa hoặc chặn nhầm.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
    if (locked.length === 0) throw notFound('Tụi mình không tìm thấy buổi này.')

    const event = await tx.event.findUnique({
      where: { id },
      select: {
        status: true,
        departmentId: true,
        title: true,
        description: true,
        eventType: true,
        audience: true,
        coverImageUrl: true,
        location: true,
        onlineUrl: true,
        contactPoint: true,
        startAt: true,
        endAt: true,
        registrationOpensAt: true,
        registrationClosesAt: true,
        capacity: true,
        allowGuestRegistration: true,
        arriveAt: true,
        qualifierStartAt: true,
        qualifierEndAt: true,
        rulesFileId: true,
        postponedAt: true,
        updatedAt: true,
      },
    })
    if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
    if (event.status !== 'DRAFT' && event.status !== 'PUBLISHED') {
      throw conflict('Buổi này đã hủy, đã kết thúc hoặc đã lưu trữ nên không sửa được nữa.')
    }

    if (updatedAt.getTime() !== event.updatedAt.getTime()) {
      throw conflict('Có người vừa lưu thay đổi khác cho buổi này. Bạn tải lại trang rồi sửa tiếp giúp nhé.')
    }

    // Không lách quyền công bố qua PATCH (docs/02 §8.3): ĐỔI đối tượng sang CLUB/PUBLIC là hành vi
    // công bố, chỉ BOARD được làm. Chỉ chặn khi đối tượng thay đổi thật: quản lý ban sửa sự kiện
    // toàn CLB thuộc ban mình mà form gửi lại đối tượng cũ không bị 403 oan.
    if (patch.audience && patch.audience !== event.audience && patch.audience !== 'DEPARTMENT' && !hasRole(user, 'BOARD')) {
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, `Đổi đối tượng sang ${patch.audience}, mức này chỉ Ban Chủ nhiệm công bố được`)
      throw forbidden('Chỉ Ban Chủ nhiệm mở được buổi cho cả CLB hoặc công khai. Bạn nhắn Ban Chủ nhiệm giúp nhé.')
    }

    if (patch.departmentId !== undefined) {
      if (patch.departmentId === null) {
        // Bỏ trống ban quản lý làm sự kiện rơi khỏi phạm vi mọi quản lý ban (chỉ BOARD còn thấy):
        // quản lý ban bị chặn để sự kiện không mất ngầm khỏi phạm vi; BOARD chủ động bỏ được như khi tạo.
        if (!hasRole(user, 'BOARD')) throw forbidden('Buổi này cần có ban phụ trách, bạn chọn giúp một ban nhé.')
      } else if (patch.departmentId !== event.departmentId) {
        // Đổi ban quản lý: quyền theo ban dùng hàm chung của rbac — quản lý ban không vượt khỏi
        // các ban mình quản lý, BOARD bất kỳ ban ACTIVE nào.
        if (!canAccessDepartment(user, patch.departmentId)) {
          throw forbidden('Bạn chỉ chuyển được buổi sang ban mình đang phụ trách. Bạn chọn lại ban giúp nhé.')
        }
        await assertDepartmentAcceptsEvents(tx, patch.departmentId)
      }
    }

    if (patch.rulesFileId && patch.rulesFileId !== event.rulesFileId) await assertRulesFile(tx, user.id, patch.rulesFileId)

    const startAt = patch.startAt ?? event.startAt
    const endAt = patch.endAt ?? event.endAt
    const shift = startAt.getTime() - event.startAt.getTime()
    const retimed = shift !== 0 || endAt.getTime() !== event.endAt.getTime()
    if (retimed) moveDeadlines(event, patch, startAt, endAt)
    const days = daysMoved(event.startAt, startAt)
    if (days !== 0) await tx.$executeRaw`UPDATE department_tasks SET "dueAt" = "dueAt" + make_interval(days => ${days}::int) WHERE "eventId" = ${id} AND "doneAt" IS NULL AND "archivedAt" IS NULL`

    // Kiểm chéo thời gian trên dữ liệu đã gộp; sai thì ZodError tự thành 422. Schema giờ nhận chuỗi
    // ISO 8601 (không còn coerce.date), nên đưa Date của bản ghi và của patch (sau transform) về chuỗi ISO.
    const merged = { ...event, ...patch }
    eventCreateSchema.parse({ ...merged, ...Object.fromEntries(DATE_FIELDS.map((field) => [field, (patch[field] === undefined ? event[field] : patch[field])?.toISOString() ?? null])) })

    // Buổi đã công bố mà đổi giờ hoặc chỗ thì phải báo cho người đã giữ chỗ.
    const changed = (field: 'location' | 'onlineUrl') => patch[field] !== undefined && patch[field] !== event[field]
    const moved = (field: 'qualifierStartAt' | 'qualifierEndAt') => patch[field] !== undefined && patch[field]?.getTime() !== event[field]?.getTime()
    // Buổi có phòng thì đổi link họp không phải là đổi chỗ.
    const placeChanged = changed('location') || (changed('onlineUrl') && !merged.location)
    const linkChanged = changed('onlineUrl') && !placeChanged
    const qualifierChanged = (moved('qualifierStartAt') || moved('qualifierEndAt')) && (merged.qualifierEndAt ?? event.qualifierEndAt ?? startAt) > new Date()
    const over = endAt < new Date()
    // Có lịch mới, chỗ mới hoặc nói rõ là giữ lịch cũ thì hết hoãn; giờ cũ đã qua mà chỉ đổi chỗ thì vẫn chờ ngày mới.
    const resumed = event.postponedAt !== null && (shift !== 0 || reopen === true || ((placeChanged || linkChanged) && !over))
    if (event.status === 'PUBLISHED' && over && (retimed || resumed)) {
      throw new z.ZodError([{ code: 'custom', path: ['endAt'], message: 'Giờ này đã qua rồi. Bạn chọn ngày giờ sắp tới giúp tụi mình nhé.' }])
    }
    const rescheduled = event.status === 'PUBLISHED' && (retimed || placeChanged || linkChanged || qualifierChanged || resumed)
    const notice: Prisma.EventUncheckedUpdateInput = {
      ...(rescheduled && { noticeAt: new Date() }),
      ...(rescheduled && shift !== 0 && { previousStartAt: event.startAt }),
      ...(resumed && { postponedAt: null, postponeReason: null }),
    }

    if (patch.capacity !== undefined && patch.capacity !== null) {
      const registered = await tx.eventRegistration.count({ where: { eventId: id, status: 'REGISTERED' } })
      if (patch.capacity < registered) {
        throw invalidInput(`Đã có ${registered} bạn giữ chỗ, nên bạn đặt số chỗ từ ${registered} trở lên nhé.`)
      }
    }

    // Runtime của Prisma coi trường undefined như không gửi; cast chỉ để Prisma nhận kiểu optional
    // có `| undefined` của Zod dưới exactOptionalPropertyTypes.
    const updated = await tx.event.update({
      where: { id },
      data: { ...patch, ...jsonPartner(patch.partner), ...notice } as Prisma.EventUncheckedUpdateInput,
      select: adminEventSelect,
    })
    // Lời báo bận là cho ngày cũ; sang ngày mới thì mọi người báo lại nếu cần. Buổi khỏi giữ chỗ thì dòng đó chỉ để giữ lời báo.
    if (vnDay(startAt) !== vnDay(event.startAt)) {
      await tx.eventRegistration.updateMany({
        where: { eventId: id, status: 'REGISTERED', attendanceStatus: 'NOT_MARKED', busyReason: { not: null } },
        data: { busyReason: null, busyNote: null, busyAt: null, ...(needsNoSeat(updated) ? { status: 'CANCELLED', cancelledAt: new Date() } : {}) },
      })
    }
    // Bật hay tắt giấy cho khách sau khi đã chốt điểm danh thì giấy đổi theo ngay.
    if (patch.guestCertificate !== undefined) await syncCertificates(tx, { eventId: id })
    if (rescheduled) {
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.EVENT_RESCHEDULE,
          targetType: 'EVENT',
          targetId: id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { previousStartAt: event.startAt, previousEndAt: event.endAt, startAt: updated.startAt, endAt: updated.endAt, placeChanged, linkChanged, qualifierChanged },
        },
        tx,
      )
    } else await auditEventEdit(tx, request, id, event, patch)
    if (rescheduled && (shift !== 0 || resumed)) await notifyMembers(tx, 'EVENT_TIME_CHANGED', id, user.id)

    // Hạ sự kiện khỏi PUBLIC (vd PUBLIC → DEPARTMENT nội bộ): trang công khai trả 404 trong khi
    // khách vẫn REGISTERED — chạy luồng email báo hủy như khi hủy sự kiện (NTF-01, EVT-09), giữ
    // nguyên dữ liệu đăng ký, và ghi audit để truy vết vì đây là hành động thu hồi công khai.
    const withdrawn = event.audience === 'PUBLIC' && patch.audience !== undefined && patch.audience !== 'PUBLIC'
    // Buổi còn hoãn thì chưa có lịch mới để báo.
    if (rescheduled && !withdrawn && updated.postponedAt === null && !needsNoSeat(updated)) await mailRescheduled(tx, id, updated.departmentId)
    if (withdrawn) {
      const notified = await mailCancelled(tx, id, updated.departmentId)
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.EVENT_UNPUBLISH,
          targetType: 'EVENT',
          targetId: id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { audience: patch.audience, previousAudience: event.audience, notified },
        },
        tx,
      )
    }

    return { ...toAdminEvent(updated), ...(rescheduled && { lastChange: { startAt: shift !== 0, endAt: endAt.getTime() !== event.endAt.getTime(), place: placeChanged, link: linkChanged, qualifier: qualifierChanged } satisfies ScheduleChange }) }
  }, { timeout: 30_000 })
}

type Deadlines = Record<'arriveAt' | 'registrationOpensAt' | 'registrationClosesAt' | 'qualifierStartAt' | 'qualifierEndAt', Date | null>

const DAY_MS = 86_400_000
/** Buổi dời mấy ngày, theo ngày ở Việt Nam; sớm lên thì là số âm. Hạn việc chuẩn bị dời theo cả hai chiều. */
const daysMoved = (from: Date, to: Date) => (Date.parse(vnDay(to)) - Date.parse(vnDay(from))) / DAY_MS

/** Các mốc đi theo giờ bắt đầu mới khi người sửa không tự đặt. Hạn nhận dời theo số ngày, giữ nguyên giờ trong ngày. */
function moveDeadlines(event: Deadlines & { startAt: Date; postponedAt: Date | null }, patch: { [K in keyof Deadlines]?: Date | null | undefined }, startAt: Date, endAt: Date) {
  const same = (left: Date | null, right: Date | null) => left?.getTime() === right?.getTime()
  // Buổi sớm lên thì hạn nhận đứng yên.
  const later = Math.max(0, daysMoved(event.startAt, startAt)) * DAY_MS
  if (patch.arriveAt === undefined && event.arriveAt) patch.arriveAt = new Date(event.arriveAt.getTime() + startAt.getTime() - event.startAt.getTime())

  // Dời chung kết không kéo sơ loại theo, trừ khi cả cuộc thi đang hoãn mà sơ loại chưa xong.
  const wholeContest = event.postponedAt !== null && event.qualifierEndAt !== null && event.qualifierEndAt > new Date()
  if (wholeContest && patch.qualifierStartAt === undefined && patch.qualifierEndAt === undefined) {
    patch.qualifierStartAt = new Date(event.qualifierStartAt!.getTime() + later)
    patch.qualifierEndAt = new Date(event.qualifierEndAt!.getTime() + later)
  }

  const closesAt = event.registrationClosesAt
  if (patch.registrationClosesAt !== undefined || !closesAt) return
  const moved = new Date(closesAt.getTime() + (event.qualifierStartAt && !wholeContest ? 0 : later))
  const latest = closesAt > event.startAt ? endAt : startAt
  if (event.qualifierStartAt && same(closesAt, event.qualifierStartAt)) patch.registrationClosesAt = patch.qualifierStartAt ?? closesAt
  else patch.registrationClosesAt = same(closesAt, event.startAt) || moved > latest ? latest : moved
  if (patch.registrationOpensAt === undefined && event.registrationOpensAt && event.registrationOpensAt >= patch.registrationClosesAt) patch.registrationOpensAt = null
}

type Edited = Record<'title' | 'location' | 'capacity' | 'startAt' | 'endAt', unknown>

/** Sửa không phải đổi giờ đã báo: ghi ô nào đổi để Nhật ký đọc được Trước/Sau. */
async function auditEventEdit(tx: Prisma.TransactionClient, request: FastifyRequest, id: string, event: Edited, patch: Partial<Edited>) {
  const same = (left: unknown, right: unknown) => (left instanceof Date && right instanceof Date ? left.getTime() === right.getTime() : left === right)
  const fields = (['title', 'location', 'capacity', 'startAt', 'endAt'] as const).filter((field) => patch[field] !== undefined && !same(patch[field], event[field]))
  if (fields.length === 0) return
  // Giờ đổi thì ghi cả đầu lẫn cuối để câu Trước/Sau đủ khoảng.
  const keys = fields.some((field) => field === 'startAt' || field === 'endAt') ? [...new Set([...fields, 'startAt' as const, 'endAt' as const])] : fields
  const pick = (source: Partial<Edited>) => Object.fromEntries(keys.map((key) => [key, source[key] === undefined ? event[key] : source[key]]))
  await audit(
    request,
    {
      action: AUDIT_ACTIONS.EVENT_UPDATE,
      targetType: 'EVENT',
      targetId: id,
      category: AuditCategory.BUSINESS,
      result: AuditResult.SUCCESS,
      metadata: { before: pick({}), after: pick(patch) },
    },
    tx,
  )
}

// ─── QUẢN TRỊ: CHUYỂN TRẠNG THÁI (docs/01 §9.2) ────────────────────────────
// Mỗi bước một route; sai bước trả 409 (BR-16). Bước PUBLISHED → ENDED do tác vụ nền
// 'event-end' làm khi qua endAt, không có route thủ công.

/** Ghi audit FAILURE cho thao tác bị chặn (sai bước chuyển, vượt quyền công bố) — ghi ngoài transaction rồi ném lỗi. */
export function transitionDenied(request: FastifyRequest, action: AuditActionName, eventId: string, reason: string) {
  return audit(request, {
    action,
    targetType: 'EVENT',
    targetId: eventId,
    category: AuditCategory.BUSINESS,
    result: AuditResult.FAILURE,
    reason,
  })
}

/** `updatedAt` của bản người duyệt vừa đọc, để không đưa lên bản chưa ai xem. */
const publishSchema = z.object({ updatedAt: isoDateTime.optional() })

/**
 * Công bố sự kiện (DRAFT → PUBLISHED). Quyền theo docs/02 §8.3: sự kiện nội bộ trong ban
 * (`audience = DEPARTMENT`) quản lý ban công bố được; `CLUB` và `PUBLIC` chỉ BOARD công bố.
 */
export async function publishEvent(request: FastifyRequest, id: string, rawBody: unknown) {
  const user = currentUser(request)
  const { updatedAt } = publishSchema.parse(rawBody ?? {})

  return db.$transaction(async (tx) => {
    // Đọc đối tượng trong transaction để quyền và điều kiện cập nhật dựa trên một ảnh chụp nhất quán:
    // PATCH đổi đối tượng chạy song song sẽ chờ khóa, không công bố theo đối tượng đã đọc cũ.
    const current = await tx.event.findUnique({ where: { id }, select: { status: true, audience: true } })
    if (!current) throw notFound('Tụi mình không tìm thấy buổi này.')

    if (current.audience !== 'DEPARTMENT' && !hasRole(user, 'BOARD')) {
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, 'Chỉ Ban Chủ nhiệm công bố được buổi cho cả CLB hoặc công khai')
      throw forbidden('Buổi cho cả CLB hoặc công khai do Ban Chủ nhiệm công bố, nên bạn gửi duyệt giúp nhé.')
    }

    // updateMany kèm điều kiện trạng thái VÀ đối tượng vừa đọc: hai request công bố/đổi đối tượng chạy
    // cùng lúc chỉ một thắng, và không bao giờ công bố nhầm sau khi đối tượng đã bị đổi ở client khác.
    const result = await tx.event.updateMany({
      where: { id, status: 'DRAFT', audience: current.audience, ...(updatedAt ? { updatedAt } : {}) },
      data: { status: 'PUBLISHED', publishRequestedAt: null },
    })
    if (result.count === 0) {
      const status = (await tx.event.findUnique({ where: { id }, select: { status: true } }))?.status
      if (status === 'DRAFT') throw conflict('Buổi này vừa được sửa sau khi bạn mở. Bạn tải lại để đọc bản mới rồi công bố nhé.')
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, `Chỉ bản nháp mới công bố được, buổi này đang ở trạng thái ${status ?? 'không rõ'}`)
      throw conflict('Buổi này không còn là bản nháp nên không công bố lại được. Bạn tải lại trang để xem bản mới nhất nhé.')
    }
    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Tụi mình không tìm thấy buổi này.')
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.EVENT_PUBLISH,
        targetType: 'EVENT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { audience: current.audience },
      },
      tx,
    )
    return toAdminEvent(updated)
  })
}

/**
 * Hủy sự kiện (PUBLISHED → CANCELLED), EVT-09: bắt buộc lý do (lưu `cancelReason`, hiện trên trang
 * công khai), GIỮ NGUYÊN mọi dữ liệu đăng ký, gửi email báo hủy cho người còn đăng ký (NTF-01).
 * Tất cả trong một transaction: rollback nghiệp vụ thì không có email nào được xếp (docs/06 §5).
 */
export async function cancelEvent(request: FastifyRequest, id: string, rawBody: unknown) {
  const { reason } = cancelEventSchema.parse(rawBody)
  const user = currentUser(request)

  // Timeout 30s thay mặc định 5s: buổi lớn mà vượt giờ thì rollback mất cả thao tác hủy.
  return db.$transaction(async (tx) => {
    // Khóa trước rồi mới lấy giờ báo, để ai giữ chỗ ngay trước đó cũng nằm trong danh sách cần báo.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
    const event = await tx.event.findUnique({ where: { id }, select: { status: true, departmentId: true, audience: true, capacity: true } })
    if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
    if (event.status !== 'PUBLISHED') {
      // Chặn cả DRAFT → CANCELLED lẫn hủy hai lần (docs/01 §9.2, BR-16).
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_CANCEL, id, `Chỉ buổi đang công bố mới hủy được, buổi này đang ở trạng thái ${event.status}`)
      throw conflict('Chỉ buổi đang công bố mới hủy được. Bạn tải lại trang để xem bản mới nhất nhé.')
    }

    const result = await tx.event.updateMany({
      where: { id, status: 'PUBLISHED' },
      data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: new Date(), noticeAt: new Date() },
    })
    if (result.count === 0) throw conflict('Buổi này vừa có thay đổi. Bạn tải lại trang rồi thử lại nhé.')

    // EVT-09: không đụng các dòng đăng ký; chỉ thông báo người còn REGISTERED.
    const notified = needsNoSeat(event) ? 0 : await mailCancelled(tx, id, event.departmentId)
    await notifyMembers(tx, 'EVENT_CANCELLED', id, user.id)

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.EVENT_CANCEL,
        targetType: 'EVENT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        reason,
        metadata: { notified },
      },
      tx,
    )

    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Tụi mình không tìm thấy buổi này.')
    return toAdminEvent(updated)
  }, { timeout: 30_000 })
}

/** Lưu trữ sự kiện: chỉ từ CANCELLED hoặc ENDED (docs/01 §9.2); ARCHIVED là trạng thái cuối. */
export async function archiveEvent(request: FastifyRequest, id: string) {
  // Route đã chặn bằng requireRole; dòng này để gọi trực tiếp service cũng phải có người đăng nhập.
  currentUser(request)

  return db.$transaction(async (tx) => {
    const result = await tx.event.updateMany({
      where: { id, status: { in: ['CANCELLED', 'ENDED'] } },
      data: { status: 'ARCHIVED' },
    })
    if (result.count === 0) {
      const status = (await tx.event.findUnique({ where: { id }, select: { status: true } }))?.status
      if (!status) throw notFound('Tụi mình không tìm thấy buổi này.')
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_ARCHIVE, id, `Chỉ buổi đã hủy hoặc đã kết thúc mới lưu trữ được, buổi này đang ở trạng thái ${status}`)
      throw conflict('Chỉ buổi đã hủy hoặc đã kết thúc mới lưu trữ được.')
    }
    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Tụi mình không tìm thấy buổi này.')
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.EVENT_ARCHIVE,
        targetType: 'EVENT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
      },
      tx,
    )
    return toAdminEvent(updated)
  })
}
