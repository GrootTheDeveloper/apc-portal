import type { FastifyBaseLogger, FastifyRequest } from 'fastify'
import { type EventPaperKind, type EventStatus, Prisma, type PrismaClient } from '../../db/generated/client.js'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, publicCode, slugify } from '../../lib/ids.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { isZaloPhone, plainPhone, ZALO_RULE } from '../../lib/phone.js'
import { checkAnswers, QuestionsSchema, type Question, visibleQuestions } from '../../lib/questions.js'
import { formatVnDateTime, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { canAccessDepartment, currentUser, departmentScope, hasRole, type AuthUser } from '../auth/rbac.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { enqueueEmail } from '../email/service.js'
import { LOOKUP_NOT_FOUND, lookupInput } from '../lookup/input.js'
import { notify } from '../notices/notify.js'
import { CONTEST_TYPE, syncCertificates } from './certificates.js'
import { CONTACT_CONSENT, guestConsent } from './guestConsent.js'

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
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month phải có dạng YYYY-MM.').optional(),
  // Tab Sắp tới, Đã qua của trang Sự kiện
  when: z.enum(['upcoming', 'past'], 'when chỉ nhận upcoming hoặc past.').optional(),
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
const recapPost = {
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

/** Chi tiết sự kiện công khai theo slug; không có, nháp, lưu trữ hay nội bộ thì 404 (docs/02 §12). */
export async function getPublicEventBySlug(slug: string) {
  const event = await db.event.findFirst({ where: { slug, ...publicVisible }, select: eventDetailSelect })
  if (!event) throw notFound('Không tìm thấy sự kiện hoặc sự kiện không còn công khai.')
  const { department, postponedAt, questions, posts, _count, ...rest } = event
  return {
    ...hideOnlineUrl(rest),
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

/** Khung thời gian đăng ký cần kiểm tra trên sự kiện (BR-08). */
type RegistrationWindow = {
  status: EventStatus
  postponedAt: Date | null
  allowGuestRegistration: boolean
  registrationOpensAt: Date | null
  registrationClosesAt: Date | null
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
  if (event.postponedAt) throw conflict('Buổi này đang tạm hoãn. Khi có ngày mới, tụi mình sẽ nhận đăng ký lại nhé.')
  if (event.registrationOpensAt && now < event.registrationOpensAt) {
    throw conflict(`Buổi này chưa mở đăng ký. Tụi mình nhận giữ chỗ từ ${formatVnDateTime(event.registrationOpensAt)}, bạn quay lại sau nhé.`)
  }
  if (event.registrationClosesAt && now > event.registrationClosesAt) {
    throw conflict(`Đã hết thời hạn đăng ký từ ${formatVnDateTime(event.registrationClosesAt)}. Nếu vẫn muốn đi, bạn nhắn fanpage hỏi thử tụi mình nhé.`)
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
  const input = guestRegistrationInput.parse(rawInput)

  // Sự kiện phải tồn tại và đang công khai: nháp, lưu trữ hay nội bộ coi như không có (docs/02 §12 → 404).
  const event = await db.event.findFirst({
    where: { slug, ...publicVisible },
    select: { id: true, ...eventWindowSelect },
  })
  if (!event) throw notFound('Không tìm thấy sự kiện hoặc sự kiện không còn công khai.')
  ensureEventAcceptsGuests(event)

  try {
    return await db.$transaction(async (tx) => {
      // Khóa dòng sự kiện: đăng ký/hủy song song xếp hàng ở đây, đếm chỗ sau khi hàng trước xong.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${event.id} FOR UPDATE`
      if (locked.length === 0) throw notFound('Không tìm thấy sự kiện hoặc sự kiện không còn công khai.')

      // Đọc lại sau khi có khóa: ban quản trị có thể vừa hủy/đổi thời gian trong lúc người dùng điền form.
      const fresh = await tx.event.findUnique({ where: { id: event.id }, select: { questions: true, ...eventWindowSelect } })
      if (!fresh) throw notFound('Không tìm thấy sự kiện hoặc sự kiện không còn công khai.')
      ensureEventAcceptsGuests(fresh)

      // Kiểm trước khi tìm email trùng, để câu trả lời sai không thành cách dò email.
      const questions = fresh.questions as Question[]
      const { clean, issues } = checkAnswers(questions, input.answers, null)
      if (issues.length > 0) throw new z.ZodError(issues)

      const registeredCount = await tx.eventRegistration.count({ where: { eventId: event.id, status: 'REGISTERED' } })

      const existing = await tx.eventRegistration.findUnique({
        where: { eventId_guestEmail: { eventId: event.id, guestEmail: input.email } },
      })
      // Đã có lượt REGISTERED: câu chung, không trả mã hay trạng thái của lượt cũ (QĐ-1).
      const full = fresh.capacity !== null && registeredCount >= fresh.capacity
      if (full || existing?.status === 'REGISTERED') throw conflict(DUPLICATE_REGISTRATION_MESSAGE)

      const guest = {
        guestFullName: input.fullName,
        guestPhone: input.phoneNumber,
        guestKind: input.guestKind,
        guestStudentId: input.guestKind === 'UMT' ? input.studentId : null,
        guestClass: input.guestKind === 'UMT' ? (input.className ?? null) : null,
        guestSchool: input.guestKind === 'OTHER_SCHOOL' ? (input.school ?? null) : null,
        answers: clean,
        registrationCode: publicCode(),
      } satisfies Prisma.EventRegistrationUncheckedUpdateInput
      const select = { id: true, registrationCode: true, ...guestSummarySelect } satisfies Prisma.EventRegistrationSelect
      // Từng hủy rồi giữ chỗ lại: dùng dòng cũ với thông tin vừa gõ, vì lời đồng ý mới là cho thông tin này. Mã phải mới, mã cũ
      // đã nằm trong email trước.
      const { id, registrationCode, ...seat } = existing
        ? await tx.eventRegistration.update({ where: { id: existing.id }, data: { ...guest, status: 'REGISTERED', cancelledAt: null, registeredAt: new Date() }, select })
        : await tx.eventRegistration.create({ data: { ...guest, eventId: event.id, guestEmail: input.email }, select })

      const said = guestConsent(input.guestKind, visibleQuestions(questions, null).length > 0)
      const subject = { subjectType: 'EVENT_REGISTRATION', subjectId: id } as const
      await recordConsent(tx, { ...subject, purpose: 'EVENT_REGISTRATION' }, { evidence: `Giữ ${said.keep}. Để ${said.purpose}. Xóa ${said.remove}.` })
      if (existing) await revokeConsent(tx, { ...subject, purpose: 'CONTACT_KEEP' })
      if (input.keepContact) await recordConsent(tx, { ...subject, purpose: 'CONTACT_KEEP' }, { evidence: CONTACT_CONSENT })
      await enqueueEmail(tx, {
        type: 'EVENT_REGISTRATION_CONFIRMED',
        to: input.email,
        refType: 'EVENT_REGISTRATION',
        refId: id,
      })
      return { registrationCode, ticket: toGuestSummary(seat) }
    })
  } catch (error) {
    // Hai request cùng email gửi song song: ràng buộc duy nhất (sự kiện, email) chặn → cùng câu chung như trùng.
    if ((error as { code?: string }).code === 'P2002') throw conflict(DUPLICATE_REGISTRATION_MESSAGE)
    throw error
  }
}

/** Thông tin đăng ký trả về cho khách (tra cứu và hủy): dữ liệu của chính người đó + tóm tắt sự kiện (BR-09). */
const guestSummarySelect = {
  guestEmail: true,
  guestFullName: true,
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  cancelledAt: true,
  certificates: { where: { kind: { not: 'TENURE' }, revokedAt: null }, select: { code: true }, take: 1 },
  event: {
    select: {
      slug: true,
      title: true,
      eventType: true,
      coverImageUrl: true,
      arriveAt: true,
      previousStartAt: true,
      postponedAt: true,
      groupUrl: true,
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
function toGuestSummary(registration: GuestSummaryRow) {
  const { event, certificates, ...registrationInfo } = registration
  const { department, groupUrl, onlineUrl, audience, ...eventInfo } = event
  const certificateCode = certificates[0]?.code ?? null
  if (audience !== 'PUBLIC' || event.status === 'DRAFT') {
    const hidden = { arriveAt: null, previousStartAt: null, postponedAt: null, startAt: null, endAt: null, location: null, registrationClosesAt: null, cancelReason: null }
    return { ...registrationInfo, certificateCode, event: { ...eventInfo, ...hidden, status: 'CANCELLED' as const, groupUrl: null, onlineUrl: null, departmentName: null } }
  }
  const postponed = event.postponedAt !== null
  const seated = registration.status === 'REGISTERED' && event.status === 'PUBLISHED' && (postponed || event.endAt > new Date())
  return {
    ...registrationInfo,
    certificateCode,
    event: { ...eventInfo, groupUrl: seated ? groupUrl : null, onlineUrl: seated && !postponed ? onlineUrl : null, departmentName: department?.name ?? null },
  }
}

/** Xem lại vé của khách; không khớp thì `null` để nơi gọi trả một câu chung cho cả đơn lẫn vé (SEC-05). */
export async function lookupGuestRegistration({ email, code }: { email: string; code: string }) {
  const registration = await db.eventRegistration.findUnique({ where: { registrationCode: code }, select: guestSummarySelect })
  return registration?.guestEmail === email ? toGuestSummary(registration) : null
}

const cancelWindowSelect = { status: true, postponedAt: true, endAt: true, registrationClosesAt: true } satisfies Prisma.EventSelect

/**
 * Còn tự hủy chỗ được không, chung cho khách và thành viên (BR-08): buổi còn công bố, chưa xong, chưa quá hạn hủy, chưa điểm danh.
 * Buổi đang hoãn thì ngày giờ và hạn cũ không còn nghĩa, nên lúc nào cũng trả chỗ được.
 */
function ensureCancellable(event: Prisma.EventGetPayload<{ select: typeof cancelWindowSelect }> | null, attendanceStatus: string, now = new Date()) {
  if (event?.status !== 'PUBLISHED') throw conflict('Buổi này đã kết thúc hoặc đã bị hủy rồi, nên không thể hủy đăng ký nữa.')
  if (attendanceStatus === 'PRESENT') throw conflict('Bạn đã điểm danh ở buổi này rồi, nên không hủy chỗ được nữa.')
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

// ─── PORTAL: SỰ KIỆN CỦA THÀNH VIÊN (E5) ────────────────────────────────────

/**
 * Thông báo 404 của portal: không tồn tại và ngoài phạm vi được xem cùng một câu, để không lộ dữ liệu
 * người dùng không được biết là có tồn tại (docs/02 mục 12.4).
 */
export const PORTAL_EVENT_NOT_FOUND_MESSAGE = 'Không tìm thấy sự kiện hoặc bạn không được xem sự kiện này.'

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
          data: { status: 'REGISTERED', cancelledAt: null, registeredAt: new Date(), registrationCode: publicCode() },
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
  .datetime({ offset: true, message: 'Thời gian phải là chuỗi ISO 8601 kèm múi giờ, ví dụ 2026-11-05T08:00:00Z.' })
  .transform((value) => new Date(value))

/**
 * Ảnh bìa chỉ nhận tệp đã tải lên qua module files, theo đúng đường dẫn công khai `/api/public/files/<mã tệp>`
 * (component FileUpload của web sinh đúng dạng này). Chặn URL ngoài và payload như `javascript:` (XSS)
 * vì web render thẳng giá trị này vào `src` của ảnh.
 */
const coverImageUrl = z
  .string()
  .trim()
  .regex(/^\/api\/public\/files\/[A-Za-z0-9]+$/, 'Ảnh bìa phải là tệp đã tải lên của CLB (/api/public/files/<mã tệp>).')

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
  onlineUrl: httpUrl('Link trực tuyến phải là địa chỉ http/https.'),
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
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'Thời gian kết thúc phải sau thời gian bắt đầu.' })
    }
    if (
      data.registrationOpensAt &&
      data.registrationClosesAt &&
      data.registrationClosesAt.getTime() <= data.registrationOpensAt.getTime()
    ) {
      ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: 'Thời gian đóng đăng ký phải sau thời gian mở đăng ký.' })
    }
    if (data.registrationClosesAt && data.registrationClosesAt.getTime() > data.endAt.getTime()) {
      ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: 'Thời gian đóng đăng ký không được sau thời gian kết thúc sự kiện.' })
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
      ctx.addIssue({ code: 'custom', path: ['allowGuestRegistration'], message: 'Chỉ sự kiện công khai (PUBLIC) mới được cho phép khách đăng ký.' })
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
  return { ...rest, registeredCount: _count.registrations }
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
  if (!department) throw invalidInput('Ban quản lý không tồn tại.')
  if (department.status === 'ARCHIVED') throw invalidInput('Ban đã lưu trữ, không nhận sự kiện mới.')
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
      ...(query.q ? [{ title: { contains: query.q, mode: 'insensitive' as const } }] : []),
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
  if (!event) throw notFound('Không tìm thấy sự kiện.')
  const { papers, ...rest } = event
  return {
    ...toAdminEvent(rest),
    returnedPapers: papers.filter((paper) => paper.status === 'RETURNED').map(({ kind, statusDate, note }) => ({ kind, statusDate, note })),
    /** tờ trình tới đâu, để hỏi lại trước khi công bố; null là chưa nộp */
    proposalStatus: papers.find((paper) => paper.kind === 'PROPOSAL')?.status ?? null,
    pendingNotices: event.noticeAt ? await db.eventRegistration.count({ where: guestsToNotify(id, event.noticeAt) }) : 0,
    lastChange: event.noticeAt ? await lastChange(id) : null,
  }
}

/** Lần đổi lịch gần nhất đổi những gì, để tin nhắn cho khách nói đúng việc; đọc lại từ nhật ký của chính lần đó. */
async function lastChange(eventId: string) {
  const row = await db.auditLog.findFirst({
    where: { targetType: 'EVENT', targetId: eventId, action: AUDIT_ACTIONS.EVENT_RESCHEDULE, result: 'SUCCESS' },
    orderBy: { createdAt: 'desc' },
    select: { metadata: true },
  })
  const change = row?.metadata as { startAt?: string; previousStartAt?: string; endAt?: string; previousEndAt?: string; placeChanged?: boolean } | null | undefined
  return change ? { startAt: change.startAt !== change.previousStartAt, endAt: change.endAt !== change.previousEndAt, place: change.placeChanged === true } : null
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
      throw forbidden('Bạn chỉ có thể tạo sự kiện cho ban mình đang quản lý.')
    }
    const managed = managedDepartmentIds(user)
    if (!input.departmentId && managed.length > 1) {
      throw invalidInput('Bạn quản lý nhiều ban, hãy chọn ban quản lý sự kiện.')
    }
    const assigned = input.departmentId ?? managed[0]
    if (!assigned) throw forbidden('Bạn không quản lý ban nào nên không tạo được sự kiện.')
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

/** Báo ở chuông cho thành viên đang giữ chỗ. */
export async function notifyMembers(tx: Prisma.TransactionClient, type: 'EVENT_TIME_CHANGED' | 'EVENT_CANCELLED', eventId: string, actorId: string) {
  const rows = await tx.eventRegistration.findMany({ where: { eventId, status: 'REGISTERED', userId: { not: null } }, select: { userId: true } })
  await notify(tx, { type, refId: eventId, userIds: rows.map((row) => row.userId), actorId })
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
    if (locked.length === 0) throw notFound('Không tìm thấy sự kiện.')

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
    if (!event) throw notFound('Không tìm thấy sự kiện.')
    if (event.status !== 'DRAFT' && event.status !== 'PUBLISHED') {
      throw conflict('Sự kiện đã hủy, đã kết thúc hoặc đã lưu trữ nên không sửa được nữa.')
    }

    if (updatedAt.getTime() !== event.updatedAt.getTime()) {
      throw conflict('Có người vừa lưu thay đổi khác cho buổi này. Bạn tải lại trang rồi sửa tiếp giúp nhé.')
    }

    // Không lách quyền công bố qua PATCH (docs/02 §8.3): ĐỔI đối tượng sang CLUB/PUBLIC là hành vi
    // công bố, chỉ BOARD được làm. Chỉ chặn khi đối tượng thay đổi thật: quản lý ban sửa sự kiện
    // toàn CLB thuộc ban mình mà form gửi lại đối tượng cũ không bị 403 oan.
    if (patch.audience && patch.audience !== event.audience && patch.audience !== 'DEPARTMENT' && !hasRole(user, 'BOARD')) {
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, `Đổi đối tượng sang ${patch.audience} — chỉ BOARD được công bố mức này`)
      throw forbidden('Chỉ Ban Chủ nhiệm được đặt đối tượng sự kiện thành toàn CLB hoặc công khai.')
    }

    if (patch.departmentId !== undefined) {
      if (patch.departmentId === null) {
        // Bỏ trống ban quản lý làm sự kiện rơi khỏi phạm vi mọi quản lý ban (chỉ BOARD còn thấy):
        // quản lý ban bị chặn để sự kiện không mất ngầm khỏi phạm vi; BOARD chủ động bỏ được như khi tạo.
        if (!hasRole(user, 'BOARD')) throw forbidden('Không thể bỏ trống ban quản lý của sự kiện.')
      } else if (patch.departmentId !== event.departmentId) {
        // Đổi ban quản lý: quyền theo ban dùng hàm chung của rbac — quản lý ban không vượt khỏi
        // các ban mình quản lý, BOARD bất kỳ ban ACTIVE nào.
        if (!canAccessDepartment(user, patch.departmentId)) {
          throw forbidden('Bạn chỉ có thể giữ sự kiện ở các ban mình quản lý.')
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

    // Kiểm chéo thời gian trên dữ liệu đã gộp; sai thì ZodError tự thành 422. Schema giờ nhận chuỗi
    // ISO 8601 (không còn coerce.date), nên đưa Date của bản ghi và của patch (sau transform) về chuỗi ISO.
    const merged = { ...event, ...patch }
    eventCreateSchema.parse({ ...merged, ...Object.fromEntries(DATE_FIELDS.map((field) => [field, (patch[field] === undefined ? event[field] : patch[field])?.toISOString() ?? null])) })

    // Buổi đã công bố mà đổi giờ hoặc chỗ thì phải báo cho người đã giữ chỗ.
    const changed = (field: 'location' | 'onlineUrl') => patch[field] !== undefined && patch[field] !== event[field]
    const placeChanged = changed('location') || changed('onlineUrl')
    const over = endAt < new Date()
    // Có lịch mới, chỗ mới hoặc nói rõ là giữ lịch cũ thì hết hoãn; giờ cũ đã qua mà chỉ đổi chỗ thì vẫn chờ ngày mới.
    const resumed = event.postponedAt !== null && (shift !== 0 || reopen === true || (placeChanged && !over))
    if (event.status === 'PUBLISHED' && over && (retimed || resumed)) {
      throw new z.ZodError([{ code: 'custom', path: ['endAt'], message: 'Giờ này đã qua rồi. Bạn chọn ngày giờ sắp tới giúp tụi mình nhé.' }])
    }
    const rescheduled = event.status === 'PUBLISHED' && (retimed || placeChanged || resumed)
    const notice: Prisma.EventUncheckedUpdateInput = {
      ...(rescheduled && { noticeAt: new Date() }),
      ...(rescheduled && shift !== 0 && { previousStartAt: event.startAt }),
      ...(resumed && { postponedAt: null, postponeReason: null }),
    }

    if (patch.capacity !== undefined && patch.capacity !== null) {
      const registered = await tx.eventRegistration.count({ where: { eventId: id, status: 'REGISTERED' } })
      if (patch.capacity < registered) {
        throw invalidInput(`Sức chứa không thể nhỏ hơn số người đã đăng ký (hiện có ${registered}).`)
      }
    }

    // Runtime của Prisma coi trường undefined như không gửi; cast chỉ để Prisma nhận kiểu optional
    // có `| undefined` của Zod dưới exactOptionalPropertyTypes.
    const updated = await tx.event.update({
      where: { id },
      data: { ...patch, ...jsonPartner(patch.partner), ...notice } as Prisma.EventUncheckedUpdateInput,
      select: adminEventSelect,
    })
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
          metadata: { previousStartAt: event.startAt, previousEndAt: event.endAt, startAt: updated.startAt, endAt: updated.endAt, placeChanged },
        },
        tx,
      )
    } else await auditEventEdit(tx, request, id, event, patch)
    if (rescheduled && (shift !== 0 || resumed)) await notifyMembers(tx, 'EVENT_TIME_CHANGED', id, user.id)

    // Hạ sự kiện khỏi PUBLIC (vd PUBLIC → DEPARTMENT nội bộ): trang công khai trả 404 trong khi
    // khách vẫn REGISTERED — chạy luồng email báo hủy như khi hủy sự kiện (NTF-01, EVT-09), giữ
    // nguyên dữ liệu đăng ký, và ghi audit để truy vết vì đây là hành động thu hồi công khai.
    if (event.audience === 'PUBLIC' && patch.audience !== undefined && patch.audience !== 'PUBLIC') {
      const registrants = await tx.eventRegistration.findMany({
        where: { eventId: id, status: 'REGISTERED' },
        select: { user: { select: { email: true } }, guestEmail: true },
      })
      const recipients = [
        ...new Set(registrants.map((row) => row.user?.email ?? row.guestEmail).filter((email): email is string => email !== null)),
      ]
      for (const to of recipients) {
        // Chỉ truyền tham chiếu, không truyền mã hay nội dung (FLOW-26, OPS-11).
        await enqueueEmail(tx, { type: 'EVENT_CANCELLED', to, refType: 'EVENT', refId: id, departmentId: updated.departmentId ?? undefined })
      }
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.EVENT_UNPUBLISH,
          targetType: 'EVENT',
          targetId: id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { audience: patch.audience, previousAudience: event.audience, notified: recipients.length },
        },
        tx,
      )
    }

    // Timeout 30s như lúc hủy: luồng hạ PUBLIC cũng xếp email tuần tự cho từng người nhận.
    return { ...toAdminEvent(updated), ...(rescheduled && { lastChange: { startAt: shift !== 0, endAt: endAt.getTime() !== event.endAt.getTime(), place: placeChanged } }) }
  }, { timeout: 30_000 })
}

type Deadlines = Record<'arriveAt' | 'registrationOpensAt' | 'registrationClosesAt' | 'qualifierStartAt' | 'qualifierEndAt', Date | null>

/** Các mốc đi theo giờ bắt đầu mới khi người sửa không tự đặt. Hạn nhận dời theo số ngày, giữ nguyên giờ trong ngày. */
function moveDeadlines(event: Deadlines & { startAt: Date; postponedAt: Date | null }, patch: { [K in keyof Deadlines]?: Date | null | undefined }, startAt: Date, endAt: Date) {
  const same = (left: Date | null, right: Date | null) => left?.getTime() === right?.getTime()
  const later = Math.max(0, Date.parse(vnDay(startAt)) - Date.parse(vnDay(event.startAt)))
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
    if (!current) throw notFound('Không tìm thấy sự kiện.')

    if (current.audience !== 'DEPARTMENT' && !hasRole(user, 'BOARD')) {
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, 'Chỉ Ban Chủ nhiệm được công bố sự kiện toàn CLB hoặc công khai')
      throw forbidden('Chỉ Ban Chủ nhiệm được công bố sự kiện toàn CLB hoặc công khai.')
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
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_PUBLISH, id, `Sai bước chuyển từ trạng thái ${status ?? 'không rõ'}`)
      throw conflict('Chỉ sự kiện ở trạng thái bản nháp mới công bố được.')
    }
    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Không tìm thấy sự kiện.')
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

  // Timeout 30s thay mặc định 5s: xếp email báo hủy tuần tự cho từng người nhận (NTF-01), sự kiện
  // lớn dễ vượt 5s và rollback mất cả thao tác hủy.
  return db.$transaction(async (tx) => {
    // Khóa trước rồi mới lấy giờ báo, để ai giữ chỗ ngay trước đó cũng nằm trong danh sách cần báo.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
    const event = await tx.event.findUnique({ where: { id }, select: { status: true, departmentId: true } })
    if (!event) throw notFound('Không tìm thấy sự kiện.')
    if (event.status !== 'PUBLISHED') {
      // Chặn cả DRAFT → CANCELLED lẫn hủy hai lần (docs/01 §9.2, BR-16).
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_CANCEL, id, `Sai bước chuyển từ trạng thái ${event.status}`)
      throw conflict('Chỉ sự kiện đang công bố mới hủy được.')
    }

    const result = await tx.event.updateMany({
      where: { id, status: 'PUBLISHED' },
      data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: new Date(), noticeAt: new Date() },
    })
    if (result.count === 0) throw conflict('Sự kiện vừa thay đổi trạng thái, hãy tải lại trang.')

    // EVT-09: không đụng các dòng đăng ký; chỉ thông báo người còn REGISTERED.
    // Thành viên lấy email từ User, khách từ guestEmail; trùng email chỉ nhận một thư.
    const registrants = await tx.eventRegistration.findMany({
      where: { eventId: id, status: 'REGISTERED' },
      select: { user: { select: { email: true } }, guestEmail: true },
    })
    const recipients = [
      ...new Set(registrants.map((row) => row.user?.email ?? row.guestEmail).filter((email): email is string => email !== null)),
    ]
    for (const to of recipients) {
      // Chỉ truyền tham chiếu, không truyền mã hay nội dung (FLOW-26, OPS-11).
      await enqueueEmail(tx, { type: 'EVENT_CANCELLED', to, refType: 'EVENT', refId: id, departmentId: event.departmentId ?? undefined })
    }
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
        metadata: { notified: recipients.length },
      },
      tx,
    )

    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Không tìm thấy sự kiện.')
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
      if (!status) throw notFound('Không tìm thấy sự kiện.')
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_ARCHIVE, id, `Sai bước chuyển từ trạng thái ${status}`)
      throw conflict('Chỉ sự kiện đã hủy hoặc đã kết thúc mới lưu trữ được.')
    }
    const updated = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!updated) throw notFound('Không tìm thấy sự kiện.')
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
