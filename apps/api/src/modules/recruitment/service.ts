import { z, ZodError } from 'zod'

import type { FastifyRequest } from 'fastify'
import { db } from '../../db/client.js'
import { Prisma, type ApplicationDecision, type ApplicationStatus, type InterviewMode, type OfferReply, type RecruitmentRound, type RecruitmentRoundStatus } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { buildUniqueSlug, publicCode, slugify } from '../../lib/ids.js'
import { shortName } from '../../lib/names.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { checkAnswers, type InterviewQuestion, type Question } from '../../lib/questions.js'
import { endOfVnDay, formatVnDateTime } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import type { AuthUser } from '../auth/rbac.js'
import { hasRole } from '../auth/rbac.js'
import { avatarPath } from '../faces/people.js'
import { recordConsent } from '../consent/service.js'
import { enqueueEmail } from '../email/service.js'
import { interviewMessages } from '../email/templates.js'
import { createAccount } from '../accounts/service.js'
import { LOOKUP_NOT_FOUND, lookupInput } from '../lookup/input.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { lockInvite } from './invites.service.js'
import { checkQuestionDepartments, DEFAULT_ROUND, findPreviousRound, lockRound, questionsToPublish, validateQuestionsUpdate } from './questions.service.js'
import { applicationScope, sealAssessments, seesWholeRound } from './scope.js'
import {
  AdminApplicationExportQuerySchema,
  AdminApplicationSearchSchema,
  ChangeApplicationStatusSchema,
  ChangeRoundStatusSchema,
  CreateRecruitmentRoundSchema,
  ReplyApplicationSchema,
  RESERVED_SLUGS,
  SubmitApplicationSchema,
  UpdateApplicationReviewSchema,
  UpdateRecruitmentRoundSchema,
} from './validation.js'
/**
 * 1. API CÔNG KHAI
 */
const publicRoundListQuery = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
})

const adminRoundListQuery = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED']).optional(),
  /** năm học bắt đầu: 2026 là 2026-2027 */
  year: z.coerce.number().int().min(2000).max(2100).optional(),
})

// Hàm lọc và chỉ trả về các trường công khai, giấu createdById, updatedAt và lọc bỏ câu hỏi ẩn
function toPublicRound(r: {
  id: string
  title: string
  slug: string
  description: string
  audience: string
  requirements: string
  status: RecruitmentRoundStatus
  opensAt: Date
  closesAt: Date
  clubYear: number | null
  interviewMode: InterviewMode | null
  allowUndecided: boolean
  interviewFrom: Date | null
  interviewTo: Date | null
  resultsBy: Date | null
  firstMeetingAt: Date | null
  departments: Array<{ id: string; name: string; code: string; description: string | null }>
  questions: unknown
}) {
  const rawQuestions = Array.isArray(r.questions) ? r.questions : []
  // Lọc bỏ câu hidden: true và không trả thuộc tính hidden ra ngoài
  const publicQuestions = (
    rawQuestions as Array<{
      id: string
      type: string
      label: string
      required?: boolean
      options?: unknown[]
      hidden?: boolean
    }>
  )
    .filter((q) => !q.hidden)
    .map(({ hidden: _hidden, ...q }) => q)
  return {
    id: r.id,
    title: r.title,
    slug: r.slug,
    description: r.description,
    audience: r.audience,
    requirements: r.requirements,
    status: r.status,
    opensAt: r.opensAt,
    closesAt: r.closesAt,
    clubYear: r.clubYear ?? schoolYearOf(r.opensAt),
    interviewMode: r.interviewMode,
    allowUndecided: r.allowUndecided,
    interviewFrom: r.interviewFrom,
    interviewTo: r.interviewTo,
    resultsBy: r.resultsBy,
    firstMeetingAt: r.firstMeetingAt,
    departments: r.departments,
    questions: publicQuestions,
  }
}

export async function listPublicRecruitmentRounds(rawQuery: unknown) {
  const query = publicRoundListQuery.parse(rawQuery)
  const where = {
    status: { in: ['OPEN', 'CLOSED'] as RecruitmentRoundStatus[] },
  }

  const [total, items] = await Promise.all([
    db.recruitmentRound.count({ where }),
    db.recruitmentRound.findMany({
      where,
      ...pageArgs(query),
      orderBy: [{ status: 'asc' }, { opensAt: 'desc' }, { id: 'desc' }],
      include: {
        departments: {
          select: { id: true, name: true, code: true, description: true },
        },
      },
    }),
  ])
  // Sử dụng toPublicRound để lọc dữ liệu
  return toPage(items.map(toPublicRound), total, query)
}

export async function getPublicRecruitmentRoundBySlug(slug: string) {
  const round = await db.recruitmentRound.findFirst({
    where: {
      slug,
      status: { in: ['OPEN', 'CLOSED'] as RecruitmentRoundStatus[] },
    },
    include: {
      departments: {
        select: { id: true, name: true, code: true, description: true },
      },
    },
  })

  if (!round) throw notFound()
  return toPublicRound(round)
}

/**
 * 2. API QUẢN TRỊ (ADMIN)
 */

const roundDepartments = { select: { id: true, name: true, code: true, description: true } } as const
const roundListSelect = {
  id: true,
  title: true,
  slug: true,
  status: true,
  opensAt: true,
  closesAt: true,
  clubYear: true,
  createdAt: true,
  updatedAt: true,
  // Tab Báo kết quả đọc ba mốc này từ danh sách; thiếu thì không nhắn được cho bạn đã được nhận.
  resultsBy: true,
  replyDueAt: true,
  firstMeetingAt: true,
  // Hộp mời phỏng vấn đọc từ danh sách để biết có cho chọn "Chưa rõ ban" không.
  allowUndecided: true,
  departments: roundDepartments,
} satisfies Prisma.RecruitmentRoundSelect
const roundSelect = {
  ...roundListSelect,
  description: true,
  audience: true,
  requirements: true,
  questions: true,
  interviewQuestions: true,
  interviewFrom: true,
  interviewTo: true,
  interviewMode: true,
} satisfies Prisma.RecruitmentRoundSelect
/** Câu hỏi đang soạn, số nhập tay của cả đợt: chỉ Ban Chủ nhiệm đọc (docs/02 §8). */
const boardRoundSelect = { ...roundSelect, questionsDraft: true, targetCount: true, importedStats: true } satisfies Prisma.RecruitmentRoundSelect

export async function listAdminRecruitmentRounds(user: AuthUser, rawQuery: unknown) {
  const query = adminRoundListQuery.parse(rawQuery)
  const scope = await applicationScope(user)
  const filters: Prisma.RecruitmentRoundWhereInput[] = []
  if (query.status) filters.push({ status: query.status })
  if (query.year !== undefined) {
    const { from, to } = schoolYearRange(query.year)
    // Đợt chưa ghi năm học thì xếp theo ngày mở.
    filters.push({ OR: [{ clubYear: query.year }, { clubYear: null, opensAt: { gte: from, lt: to } }] })
  }
  // Trưởng ban chỉ thấy đợt có đơn muốn vào ban mình, và chỉ đếm các đơn đó.
  if (!seesWholeRound(scope)) filters.push({ applications: { some: scope } })
  const where: Prisma.RecruitmentRoundWhereInput = { AND: filters }

  const [total, items] = await Promise.all([
    db.recruitmentRound.count({ where }),
    db.recruitmentRound.findMany({
      where,
      ...pageArgs(query),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { ...roundListSelect, ...(seesWholeRound(scope) ? { targetCount: true } : {}), ...(hasRole(user, 'BOARD') ? { importedStats: true } : {}), _count: { select: { applications: { where: scope } } } },
    }),
  ])

  return { ...toPage(items, total, query), wholeRound: seesWholeRound(scope) }
}

export async function getAdminRecruitmentRoundById(id: string, user: AuthUser) {
  const scope = await applicationScope(user)
  const round = await db.recruitmentRound.findUnique({
    where: { id },
    select: {
      ...(hasRole(user, 'BOARD') ? boardRoundSelect : roundSelect),
      ...(seesWholeRound(scope) ? { targetCount: true } : {}),
      _count: { select: { applications: { where: scope } } },
    },
  })

  if (!round) throw notFound()

  // Không có đơn nào trong phạm vi thì 404, không lộ là đợt có tồn tại (docs/02 §12).
  if (!seesWholeRound(scope) && round._count.applications === 0) throw notFound()
  if (!hasRole(user, 'BOARD')) return round

  const [previousRound, waitingCount] = await Promise.all([
    findPreviousRound(db, { id: { not: round.id }, createdAt: { lt: round.createdAt } }),
    db.recruitmentReminder.count({ where: { contactedAt: null } }),
  ])
  return { ...round, previousRound: previousRound && { id: previousRound.id, title: previousRound.title }, waitingCount }
}

/** Bản xem trước: câu hỏi đang soạn thay cho bản đang trên web. */
export async function previewRecruitmentRound(id: string, user: AuthUser) {
  const round = await getAdminRecruitmentRoundById(id, user)
  const draft = 'questionsDraft' in round ? round.questionsDraft : null
  return toPublicRound({ ...round, questions: draft ?? round.questions })
}

type Milestones = Pick<RecruitmentRound, 'opensAt' | 'closesAt' | 'interviewFrom' | 'interviewTo' | 'resultsBy' | 'replyDueAt' | 'firstMeetingAt'>
const MILESTONES = ['opensAt', 'closesAt', 'interviewFrom', 'interviewTo', 'resultsBy', 'replyDueAt', 'firstMeetingAt'] as const

/** Các mốc phải nối tiếp nhau; mốc còn trống thì bỏ qua. */
function checkMilestones(round: Milestones) {
  const issues: z.ZodIssue[] = []
  const inOrder = (from: Date | null, field: keyof Milestones, message: string) => {
    const to = round[field]
    if (from && to && endOfVnDay(to) < from) issues.push({ code: 'custom', path: [field], message, input: to })
  }
  if (round.closesAt <= round.opensAt) issues.push({ code: 'custom', path: ['closesAt'], message: 'Ngày cuối nhận đơn cần sau ngày bắt đầu.', input: round.closesAt })
  inOrder(round.opensAt, 'interviewFrom', 'Ngày đầu phỏng vấn cần sau ngày mở nhận đơn.')
  inOrder(round.interviewFrom, 'interviewTo', 'Ngày cuối phỏng vấn cần sau ngày đầu phỏng vấn.')
  inOrder(round.closesAt, 'resultsBy', 'Ngày có kết quả cần sau khi đóng nhận đơn.')
  inOrder(round.interviewTo, 'resultsBy', 'Ngày có kết quả cần sau khi phỏng vấn xong.')
  inOrder(round.resultsBy, 'replyDueAt', 'Hạn trả lời cần sau ngày có kết quả.')
  inOrder(round.resultsBy, 'firstMeetingAt', 'Buổi đầu tiên cần sau ngày có kết quả.')
  if (issues.length > 0) throw new ZodError(issues)
}

const toDate = (value: string | null | undefined) => (value ? new Date(value) : null)

async function checkDepartments(departmentIds: readonly string[]) {
  const active = await db.department.count({ where: { id: { in: [...departmentIds] }, status: 'ACTIVE' } })
  if (active === new Set(departmentIds).size) return
  const message = 'Có ban không còn hoạt động nên chưa mở tuyển được. Bạn chọn lại các ban giúp nhé.'
  throw new ZodError([{ code: 'custom', path: ['departmentIds'], message, input: departmentIds }])
}

export async function createRecruitmentRound(request: FastifyRequest, body: unknown, user: AuthUser) {
  const data = CreateRecruitmentRoundSchema.parse(body)
  const milestones: Milestones = {
    opensAt: new Date(data.opensAt),
    closesAt: new Date(data.closesAt),
    interviewFrom: toDate(data.interviewFrom),
    interviewTo: toDate(data.interviewTo),
    resultsBy: toDate(data.resultsBy),
    replyDueAt: toDate(data.replyDueAt),
    firstMeetingAt: toDate(data.firstMeetingAt),
  }
  checkMilestones(milestones)
  await checkDepartments(data.departmentIds)
  if (data.questions) checkQuestionDepartments(data.questions, data.departmentIds)

  const slugTaken = async (slug: string) => RESERVED_SLUGS.includes(slug) || (await db.recruitmentRound.count({ where: { slug } })) > 0
  if (data.slug && (await slugTaken(data.slug))) throw conflict('Đường dẫn này đã có đợt khác dùng, bạn chọn đường dẫn khác giúp nhé.', { field: 'slug' })
  const slug = data.slug ?? (await buildUniqueSlug(slugify(data.title) || 'dot-tuyen', slugTaken))

  // Phần không hỏi trong hộp mở đợt thì chép từ đợt trước.
  const previous = (await findPreviousRound(db)) ?? DEFAULT_ROUND
  const copied = (previous.questions as unknown as Question[]).filter(
    (question) => !question.hidden && (!question.departmentId || data.departmentIds.includes(question.departmentId)),
  )
  const asked = (previous.interviewQuestions as unknown as InterviewQuestion[]).filter((question) => !question.hidden)

  return db.$transaction(async (tx) => {
    const round = await tx.recruitmentRound.create({
      data: {
        ...milestones,
        title: data.title,
        slug,
        description: data.description ?? previous.description,
        audience: data.audience ?? previous.audience,
        requirements: data.requirements ?? previous.requirements,
        clubYear: schoolYearOf(milestones.opensAt),
        targetCount: data.targetCount ?? null,
        allowUndecided: data.allowUndecided ?? true,
        interviewMode: data.interviewMode ?? null,
        questions: data.questions ?? copied,
        interviewQuestions: asked.length > 0 ? asked : DEFAULT_ROUND.interviewQuestions,
        createdById: user.id,
        departments: {
          connect: data.departmentIds.map((id) => ({ id })),
        },
      },
      select: boardRoundSelect,
    })

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.RECRUITMENT_CREATE_ROUND,
        targetType: 'RecruitmentRound',
        targetId: round.id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { title: round.title, slug: round.slug },
      },
      tx,
    )

    return round
  })
}

/**
 * Sửa đợt. Đợt đang mở: hạn chỉ dời về sau, không đổi đường dẫn và ngày đã bắt đầu. Đợt đã đóng: chỉ sửa số bạn dự kiến và
 * các mốc phía sau, hoặc đặt hạn nhận đơn mới để mở lại. Đợt đã lưu trữ thì không sửa.
 */
export async function updateRecruitmentRound(request: FastifyRequest, id: string, body: unknown) {
  const { updatedAt, departmentIds, questions, ...data } = UpdateRecruitmentRoundSchema.parse(body)
  if (departmentIds) await checkDepartments(departmentIds)

  return db.$transaction(async (tx) => {
    // Giữ khóa tới khi đếm đơn xong để không có đơn nộp chen ngang.
    await lockRound(tx, id, updatedAt)
    const round = await tx.recruitmentRound.findUniqueOrThrow({
      where: { id },
      include: { departments: { select: { id: true } }, _count: { select: { applications: true } } },
    })
    if (round.status === 'ARCHIVED') throw conflict('Đợt này đã lưu trữ nên bạn chỉ có thể xem lại.')

    const now = new Date()
    const dates = Object.fromEntries(MILESTONES.flatMap((field) => (data[field] === undefined ? [] : [[field, toDate(data[field])]]))) as Partial<Milestones>
    const next = { ...round, ...dates }
    const moved = (field: 'opensAt' | 'closesAt') => next[field].getTime() !== round[field].getTime()
    const reopening = round.status === 'CLOSED' && moved('closesAt')

    if (round.status !== 'DRAFT') {
      if (data.slug && data.slug !== round.slug) throw conflict('Đợt đã mở nên không đổi đường dẫn được nữa.', { field: 'slug' })
      if (moved('opensAt') && (round.opensAt <= now || round.status === 'CLOSED')) throw conflict('Đợt đã bắt đầu nhận đơn nên không đổi ngày bắt đầu được nữa.', { field: 'opensAt' })
    }
    if (round.status === 'OPEN' && next.closesAt < round.closesAt) {
      throw conflict('Đợt đang mở thì hạn chỉ dời về sau được. Muốn dừng ngay, bạn bấm Đóng nhận đơn sớm nhé.', { field: 'closesAt' })
    }
    if (reopening && next.closesAt <= now) throw conflict('Bạn chọn một ngày sắp tới thì đợt mới mở lại được nhé.', { field: 'closesAt' })
    if (round.status === 'CLOSED' && !reopening) {
      const sameDepartments = !departmentIds || (departmentIds.length === round.departments.length && round.departments.every((department) => departmentIds.includes(department.id)))
      const sameText = (['title', 'description', 'audience', 'requirements', 'allowUndecided'] as const).every((field) => data[field] === undefined || data[field] === round[field])
      if (!sameDepartments || !sameText || questions) {
        throw conflict('Đợt đã đóng nhận đơn nên chỉ còn sửa được số bạn dự kiến và các mốc phía sau. Muốn mở lại, bạn chọn hạn nhận đơn mới nhé.')
      }
    }
    if (Object.keys(dates).length > 0) checkMilestones(next)

    if (departmentIds) {
      const removedDeptWithApp = await tx.membershipApplication.findFirst({
        where: { recruitmentRoundId: id, desiredDepartmentId: { notIn: departmentIds } },
        select: { id: true },
      })
      if (removedDeptWithApp) throw conflict('Ban này đã có đơn nên không bỏ ra khỏi đợt được.', { field: 'departmentIds' })
    }
    if (questions) {
      checkQuestionDepartments(questions, departmentIds ?? round.departments.map((department) => department.id))
      if (round._count.applications > 0) validateQuestionsUpdate((round.questions as unknown as Question[]) ?? [], questions)
    }

    const updated = await tx.recruitmentRound.update({
      where: { id },
      data: {
        ...(Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as Prisma.RecruitmentRoundUpdateInput),
        ...dates,
        ...(dates.opensAt && { clubYear: schoolYearOf(dates.opensAt) }),
        ...(questions && { questions, questionsDraft: Prisma.DbNull }),
        ...(departmentIds && { departments: { set: departmentIds.map((departmentId) => ({ id: departmentId })) } }),
        ...(reopening && { status: 'OPEN' as const }),
      },
      select: boardRoundSelect,
    })

    // Hạn dời thì link mời chưa dùng cũng theo hạn mới; lời mời đã bỏ (hết hạn từ lúc bỏ) và đã xóa tên thì không sống lại.
    if (moved('closesAt')) {
      await tx.recruitmentInvite.updateMany({
        where: { recruitmentRoundId: id, applicationId: null, phoneNumber: { not: '' }, OR: [{ expiresAt: round.closesAt }, { expiresAt: { gt: now } }] },
        data: { expiresAt: updated.closesAt },
      })
    }

    await audit(
      request,
      {
        action: reopening ? AUDIT_ACTIONS.RECRUITMENT_REOPEN_ROUND : AUDIT_ACTIONS.RECRUITMENT_UPDATE_ROUND,
        targetType: 'RecruitmentRound',
        targetId: round.id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: reopening
          ? { fromStatus: 'CLOSED', toStatus: 'OPEN', previousClosesAt: round.closesAt, closesAt: updated.closesAt }
          : { title: updated.title, slug: updated.slug },
      },
      tx,
    )

    return updated
  })
}

const ROUND_STATUS_LABELS: Record<RecruitmentRoundStatus, string> = { DRAFT: 'còn là bản nháp', OPEN: 'đang mở', CLOSED: 'đã đóng', ARCHIVED: 'đã lưu trữ' }

/**
 * Chuyển trạng thái theo máy trạng thái PRD 9.2:
 * DRAFT -> OPEN -> CLOSED -> ARCHIVED. Mở lại đợt đã đóng thì đặt hạn mới ở `updateRecruitmentRound`.
 */
export async function changeRecruitmentRoundStatus(
  request: FastifyRequest,
  id: string,
  body: unknown,
) {
  const { status: targetStatus } = ChangeRoundStatusSchema.parse(body)

  const round = await db.recruitmentRound.findUnique({ where: { id } })
  if (!round) throw notFound()

  const current = round.status
  const validTransitions: Record<RecruitmentRoundStatus, RecruitmentRoundStatus[]> = {
    DRAFT: ['OPEN'],
    OPEN: ['CLOSED'],
    CLOSED: ['ARCHIVED'],
    ARCHIVED: [],
  }

  if (!validTransitions[current].includes(targetStatus)) {
    throw conflict(`Đợt tuyển ${ROUND_STATUS_LABELS[current]} nên chưa làm được việc này.`)
  }

  const now = new Date()

  // Chặn mở đợt khi closeAt đã ở quá khứ
  if (targetStatus === 'OPEN' && round.closesAt <= now){
    throw conflict('Hạn nhận đơn đã qua. Bạn chọn lại ngày cuối nhận đơn rồi mở nhé.')
  }

  const updateData: Prisma.RecruitmentRoundUpdateManyMutationInput = {
    status: targetStatus,
  }

  // Nếu đóng sớm khi đang OPEN: đặt closesAt = hiện tại (REC-16)
  if (targetStatus === 'CLOSED' && current === 'OPEN') {
    // Chặn đóng sớm khi opensAt còn ở tương lai (chưa mở thì không đóng sớm)
    if (round.opensAt > now){
      throw conflict('Đợt này chưa tới ngày nhận đơn nên chưa cần đóng.')
    }
    updateData.closesAt = now
  }

  return db.$transaction(async (tx) => {
    if (targetStatus === 'OPEN') {
      // Câu hỏi vừa sửa được đưa lên cùng lúc với mở đợt.
      await lockRound(tx, id)
      updateData.questions = await questionsToPublish(tx, id)
      updateData.questionsDraft = Prisma.DbNull
    }
    // Dùng updateMany với điều kiện status: current để chống bấm 2 lần ghi 2 audit
    const  { count } = await tx.recruitmentRound.updateMany({
      where: { id, status : current  },
      data: updateData,
    })

    if (count === 0){
      throw conflict('Có người vừa cập nhật đợt tuyển này. Bạn tải lại để xem bản mới nhất nhé.')
    }

    const updated = await tx.recruitmentRound.findUniqueOrThrow({
      where: { id },
      select: boardRoundSelect,
    })

    const action = 
    targetStatus === 'OPEN'
      ? AUDIT_ACTIONS.RECRUITMENT_OPEN_ROUND
      : targetStatus === 'CLOSED'
        ? AUDIT_ACTIONS.RECRUITMENT_CLOSE_ROUND
        : AUDIT_ACTIONS.RECRUITMENT_ARCHIVE_ROUND

    await audit(
      request,
      {
        action,
        targetType: 'RecruitmentRound',
        targetId: round.id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { fromStatus: current, toStatus: targetStatus },
      },
      tx,
    )

    return updated
  })
}

/**
 * 3. TÁC VỤ NỀN: Tự động đóng đợt OPEN đã hết hạn (REC-16)
 */
export async function closeExpiredRecruitmentRounds() {
  const now = new Date()
  const expiredRounds = await db.recruitmentRound.findMany({
    where: {
      status: 'OPEN',
      closesAt: { lte: now },
    },
  })

  for (const round of expiredRounds) {
    await db.$transaction(async (tx) => {
      // Dùng updateMany để chỉ đóng nếu đợt vẫn còn OPEN
      const { count } = await tx.recruitmentRound.updateMany({
        where: { id: round.id, status : 'OPEN' },
        data: { status: 'CLOSED' },
      })

      if (count === 0) return // Đã được xử lý bởi thao tác khác, bỏ qua
      

      await audit(
        { service: 'round-close' },
        {
          action: AUDIT_ACTIONS.RECRUITMENT_AUTO_CLOSE,
          targetType: 'RecruitmentRound',
          targetId: round.id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { 
           fromStatus: 'OPEN',
           toStatus: 'CLOSED',
           reason: 'Tự động đóng do hết hạn', 
           closesAt: round.closesAt },
        },
        tx,
      )
    })
  }
}
/**
 * 4. NỘP ĐƠN ỨNG TUYỂN (R3, FLOW-04)
 */
/** Trùng email hay trùng MSSV đều một câu, không nói phần nào trùng (SEC-05). `reason` để web hiện đúng hộp. */
const duplicateApplication = () =>
  conflict('Tụi mình không tạo thêm đơn mới. Nếu đã nộp, bạn có thể xem lại ở mục Xem lại đơn, vé hoặc nhắn fanpage nhé.', { reason: 'duplicate' })

/** Những gì trả cho người vừa nộp đơn. */
const receiptSelect = {
  profileCode: true,
  applicantEmail: true,
  phoneNumber: true,
  recruitmentRoundId: true,
  recruitmentRound: { select: { resultsBy: true } },
} satisfies Prisma.MembershipApplicationSelect

const toReceipt = (app: Prisma.MembershipApplicationGetPayload<{ select: typeof receiptSelect }>) => ({
  profileCode: app.profileCode,
  applicantEmail: app.applicantEmail,
  phoneNumber: app.phoneNumber,
  resultsBy: app.recruitmentRound.resultsBy,
})

export async function submitApplication(
  slug: string,
  rawBody: unknown,
  idempotencyKey?: string,
  user?: AuthUser | null,
) {
  if (user) throw forbidden('Bạn đang đăng nhập bằng tài khoản thành viên nên không cần nộp đơn nữa.')

  const input = SubmitApplicationSchema.parse(rawBody)

  const initialRound = await db.recruitmentRound.findUnique({ where: { slug }, select: { id: true, status: true } })
  if (!initialRound || initialRound.status !== 'OPEN') {
    throw notFound('Tụi mình không tìm thấy đợt tuyển này, hoặc đợt đã đóng rồi.')
  }

  // Gửi lặp cùng khóa (bấm hai lần, mạng chập chờn) thì trả lại đơn đã tạo.
  const findReplay = async (client: Prisma.TransactionClient) => {
    if (!idempotencyKey) return null
    const app = await client.membershipApplication.findUnique({ where: { idempotencyKey }, select: receiptSelect })
    if (app && app.recruitmentRoundId !== initialRound.id) throw conflict('Lần gửi này thuộc một đợt tuyển khác. Bạn tải lại trang rồi thử lại nhé.')
    return app
  }

  try {
    return await db.$transaction(async (tx) => {
      // Khóa FOR SHARE: nhiều người nộp song song được, nhưng phải chờ nếu đợt đang được sửa (FOR UPDATE).
      await tx.$queryRaw`SELECT id FROM "recruitment_rounds" WHERE id = ${initialRound.id} FOR SHARE`
      const round = await tx.recruitmentRound.findUniqueOrThrow({
        where: { id: initialRound.id },
        include: { departments: { select: { id: true } } },
      })

      const now = new Date()
      if (round.status !== 'OPEN' || now < round.opensAt || now > round.closesAt) {
        throw conflict('Đợt này hiện không nhận đơn. Nếu bạn lỡ hạn một chút, bạn nhắn fanpage giúp tụi mình nhé.')
      }

      const replay = await findReplay(tx)
      if (replay) return toReceipt(replay)

      const { desiredDepartmentId } = input
      const inRound = desiredDepartmentId === null ? round.allowUndecided : round.departments.some(({ id }) => id === desiredDepartmentId)
      const { clean: answers, issues } = checkAnswers((round.questions as unknown as Question[]) || [], input.answers, desiredDepartmentId)
      if (!inRound) issues.unshift({ code: 'custom', path: ['desiredDepartmentId'], message: 'Bạn chọn một ban đang tuyển trong đợt này nhé.' })
      if (issues.length > 0) throw new ZodError(issues.map((issue) => ({ ...issue, input: undefined })))

      const invite = await lockInvite(tx, round.id, input.inviteToken)
      // Người mời chỉ quyết được cho ban mình mời: bạn ấy chọn ban khác thì đơn xét từ đầu như mọi đơn.
      const invited = invite !== null && (invite.departmentId === null || invite.departmentId === desiredDepartmentId)

      const data = {
        profileCode: publicCode(12),
        idempotencyKey: idempotencyKey ?? null,
        applicantName: input.applicantName,
        applicantEmail: input.applicantEmail,
        studentId: input.studentId,
        phoneNumber: input.phoneNumber,
        major: input.major,
        cohort: input.cohort,
        desiredDepartmentId,
        answers: answers as Prisma.InputJsonValue,
        status: invited ? ('INTERVIEW' as const) : ('NEW' as const),
        source: invite ? ('INVITE' as const) : ('WEB' as const),
      }

      // Mỗi đợt một đơn cho một email và một MSSV (REC-05, BR-05). Đơn đã rút thì được nộp lại, dùng lại chính dòng đó.
      const same = await tx.membershipApplication.findMany({
        where: { recruitmentRoundId: round.id, OR: [{ applicantEmail: input.applicantEmail }, { studentId: input.studentId }] },
        take: 2,
        select: { id: true, status: true },
      })
      const withdrawn = same.length === 1 && same[0]!.status === 'WITHDRAWN' ? same[0]! : null
      if (same.length > 0 && !withdrawn) throw duplicateApplication()
      if (withdrawn) await reopenWithdrawn(tx, withdrawn.id, data, now)

      const { id, ...application } = withdrawn
        ? await tx.membershipApplication.findUniqueOrThrow({ where: { id: withdrawn.id }, select: { id: true, ...receiptSelect } })
        : await tx.membershipApplication.create({ data: { ...data, recruitmentRoundId: round.id }, select: { id: true, ...receiptSelect } })

      if (invite) {
        // Đơn nộp lại sau khi rút có thể còn gắn lời mời lần trước.
        await tx.recruitmentInvite.updateMany({ where: { applicationId: id }, data: { applicationId: null, expiresAt: now } })
        await tx.recruitmentInvite.update({ where: { id: invite.id }, data: { applicationId: id } })
      }
      if (invited) {
        const step = { applicationId: id, reason: 'Được mời phỏng vấn thẳng', changedById: invite.createdById }
        await tx.applicationStatusHistory.createMany({
          data: [
            { ...step, fromStatus: 'NEW', toStatus: 'REVIEWING', changedAt: new Date(now.getTime() + 1) },
            { ...step, fromStatus: 'REVIEWING', toStatus: 'INTERVIEW', changedAt: new Date(now.getTime() + 2) },
          ],
        })
      }

      await recordConsent(tx, { subjectType: 'APPLICATION', subjectId: id, purpose: 'RECRUITMENT_PROCESSING' })
      await enqueueEmail(tx, {
        type: 'APPLICATION_SUBMITTED',
        to: application.applicantEmail,
        refType: 'APPLICATION',
        refId: id,
        departmentId: desiredDepartmentId ?? undefined,
      })
      return toReceipt(application)
    })
  } catch (error) {
    // Lượt gửi song song cùng khóa vừa tạo xong đơn: trả đúng đơn đó.
    const replay = await findReplay(db)
    if (replay) return toReceipt(replay)
    if ((error as { code?: string }).code === 'P2002') throw duplicateApplication()
    throw error
  }
}

const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  NEW: 'Đơn mới',
  REVIEWING: 'Đang xem',
  INTERVIEW: 'Phỏng vấn',
  WAITLISTED: 'Dự bị',
  ACCEPTED: 'Đã nhận',
  REJECTED: 'Không nhận',
  WITHDRAWN: 'Đã rút đơn',
}
/** Nộp lại sau khi rút: thay dữ liệu, mã mới, bỏ kết quả và lịch hẹn của lần trước. Ghi chú nội bộ và lịch sử vẫn giữ. */
async function reopenWithdrawn(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.MembershipApplicationUncheckedUpdateManyInput & { applicantEmail: string; desiredDepartmentId: string | null },
  now: Date,
) {
  const { count } = await tx.membershipApplication.updateMany({
    where: { id, status: 'WITHDRAWN' },
    data: {
      ...data,
      submittedAt: now,
      faculty: null,
      skills: null,
      experience: null,
      decision: null,
      decidedDepartmentId: null,
      decidedAt: null,
      decidedById: null,
      resultNotifiedAt: null,
      resultNotifiedById: null,
      replyDueAt: null,
      offerReply: null,
      offerRepliedAt: null,
      offerRepliedById: null,
    },
  })
  if (count === 0) throw duplicateApplication()
  await tx.interview.updateMany({ where: { applicationId: id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } })
  await tx.applicationStatusHistory.create({
    data: { applicationId: id, fromStatus: 'WITHDRAWN', toStatus: 'NEW', reason: 'Bạn ấy nộp lại đơn', changedById: null },
  })

  // Thư cũ đọc đơn lúc gửi hoặc lúc xem, nên phải đi theo đơn: ban cũ thôi thấy, thư chưa gửi (có mã mới) chỉ về email mới.
  const interviews = await tx.interview.findMany({ where: { applicationId: id }, select: { id: true } })
  const mails = { refType: { in: ['APPLICATION', 'INTERVIEW'] }, refId: { in: [id, ...interviews.map((interview) => interview.id)] } }
  await tx.notificationDelivery.updateMany({ where: mails, data: { departmentId: data.desiredDepartmentId } })
  await tx.notificationDelivery.updateMany({ where: { ...mails, status: { not: 'SENT' } }, data: { recipient: data.applicantEmail } })
}


/** Đơn còn rút được: chưa báo kết quả cuối (REC-13). */
const WITHDRAWABLE = ['NEW', 'REVIEWING', 'INTERVIEW', 'WAITLISTED'] as const satisfies readonly ApplicationStatus[]

const applicantSelect = {
  id: true,
  profileCode: true,
  applicantName: true,
  applicantEmail: true,
  status: true,
  desiredDepartmentId: true,
  desiredDepartment: { select: { name: true } },
  decidedDepartment: { select: { name: true } },
  replyDueAt: true,
  offerReply: true,
  convertedUserId: true,
  recruitmentRound: {
    select: { title: true, slug: true, status: true, opensAt: true, closesAt: true, resultsBy: true, replyDueAt: true, firstMeetingAt: true },
  },
  interviews: {
    // Lịch mới xếp mà chưa nhắn cho ứng viên thì chưa hiện, vì giờ còn có thể đổi.
    where: { status: 'SCHEDULED', invitedAt: { not: null } },
    take: 1,
    select: {
      startAt: true,
      endAt: true,
      mode: true,
      location: true,
      onlineUrl: true,
      assessments: {
        orderBy: { interviewerId: 'asc' },
        select: { interviewer: { select: { id: true, fullName: true, shareCode: true, avatarUrl: true } } },
      },
    },
  },
} satisfies Prisma.MembershipApplicationSelect

type ApplicantRow = Prisma.MembershipApplicationGetPayload<{ select: typeof applicantSelect }>

/** Đã có tài khoản thì coi như đã nhận lời, dù câu trả lời được nói miệng. */
const replyOf = (app: ApplicantRow): OfferReply | null => app.offerReply ?? (app.convertedUserId ? 'JOIN' : null)
/** Hạn riêng của bạn dự bị được mời sau, không có thì theo hạn chung của đợt. */
const replyDueOf = (app: ApplicantRow) => app.replyDueAt ?? app.recruitmentRound.replyDueAt

/** Ảnh người phỏng vấn chỉ có khi bạn ấy đang đồng ý công khai cả tên lẫn ảnh. */
async function interviewerPhotos(people: { id: string; shareCode: string | null; avatarUrl: string | null }[]) {
  const withPhoto = people.filter((person) => person.shareCode && person.avatarUrl)
  if (withPhoto.length === 0) return new Map<string, string>()
  const consents = await db.consentRecord.findMany({
    where: { subjectType: 'USER', subjectId: { in: withPhoto.map((person) => person.id) }, purpose: { in: ['PUBLIC_NAME', 'PUBLIC_PHOTO'] }, targetType: null, targetId: null, revokedAt: null },
    select: { subjectId: true, purpose: true },
  })
  const agreed = (id: string, purpose: string) => consents.some((row) => row.subjectId === id && row.purpose === purpose)
  return new Map(withPhoto.filter(({ id }) => agreed(id, 'PUBLIC_NAME') && agreed(id, 'PUBLIC_PHOTO')).map(({ id, shareCode }) => [id, avatarPath(shareCode!)]))
}

/**
 * Những gì ứng viên được thấy về đơn của mình: không có ghi chú, phiếu, người xét (BR-07), và không có quyết định đã
 * chốt mà chưa báo (REC-18).
 */
async function toApplicantView(app: ApplicantRow) {
  const { recruitmentRound: round, status } = app
  const accepted = status === 'ACCEPTED'
  const now = new Date()
  const interview = app.interviews[0]
  const interviewers = interview?.assessments.map((row) => row.interviewer) ?? []
  const photos = await interviewerPhotos(interviewers)
  return {
    profileCode: app.profileCode,
    applicantName: app.applicantName,
    roundTitle: round.title,
    roundSlug: round.slug,
    roundOpen: round.status === 'OPEN' && round.opensAt <= now && now <= round.closesAt,
    roundClosesAt: round.closesAt,
    resultsBy: round.resultsBy,
    firstMeetingAt: round.firstMeetingAt,
    departmentName: ((accepted && app.decidedDepartment) || app.desiredDepartment)?.name ?? null,
    status,
    canWithdraw: (WITHDRAWABLE as readonly string[]).includes(status),
    replyDueAt: accepted ? replyDueOf(app) : null,
    offerReply: accepted ? replyOf(app) : null,
    interview: interview
      ? {
          startAt: interview.startAt,
          endAt: interview.endAt,
          mode: interview.mode,
          location: interview.location,
          onlineUrl: interview.onlineUrl,
          interviewers: interviewers.map(({ id, fullName }) => ({ name: shortName(fullName), photoUrl: photos.get(id) ?? null })),
        }
      : null,
  }
}

async function findOwnApplication({ email, code }: { email: string; code: string }) {
  const app = await db.membershipApplication.findUnique({ where: { profileCode: code }, select: applicantSelect })
  return app?.applicantEmail.toLowerCase() === email ? app : null
}

/** Xem lại đơn (FLOW-05); không khớp thì `null` để nơi gọi trả một câu chung cho cả đơn lẫn vé. */
export async function lookupApplication(input: { email: string; code: string }) {
  const app = await findOwnApplication(input)
  return app && toApplicantView(app)
}

/** Ứng viên tự rút đơn khi chưa có kết quả cuối (FLOW-05, REC-13). */
export async function withdrawApplication(request: FastifyRequest, rawInput: unknown) {
  const input = lookupInput.parse(rawInput)
  const app = await findOwnApplication(input)
  if (!app) throw notFound(LOOKUP_NOT_FOUND)

  await db.$transaction(async (tx) => {
    // Trạng thái nằm trong điều kiện ghi: hai lượt bấm song song chỉ một lượt thắng, không đè lên kết quả vừa báo (BR-16).
    const { count } = await tx.membershipApplication.updateMany({
      where: { id: app.id, status: app.status, AND: { status: { in: [...WITHDRAWABLE] } } },
      data: { status: 'WITHDRAWN' },
    })
    if (count === 0) throw conflict('Đơn này đã có kết quả hoặc đã được rút rồi, nên bạn không rút được nữa.')

    // Trả lại giờ cho người phỏng vấn.
    await tx.interview.updateMany({ where: { applicationId: app.id, status: 'SCHEDULED', startAt: { gt: new Date() } }, data: { status: 'CANCELLED' } })
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, fromStatus: app.status, toStatus: 'WITHDRAWN', reason: 'Bạn ấy tự rút đơn', changedById: null },
    })
    // Nhật ký không ghi mã hồ sơ (OPS-11, BR-07).
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.APPLICATION_WITHDRAW,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        targetType: 'APPLICATION',
        targetId: app.id,
        metadata: { fromStatus: app.status, toStatus: 'WITHDRAWN' },
      },
      tx,
    )
    await enqueueEmail(tx, {
      type: 'APPLICATION_STATUS',
      to: app.applicantEmail,
      refType: 'APPLICATION',
      refId: app.id,
      departmentId: app.desiredDepartmentId ?? undefined,
    })
  })
  return toApplicantView({ ...app, status: 'WITHDRAWN', interviews: [] })
}

/** Bạn được nhận trả lời lời mời, một lần và trong hạn (REC-18). Gửi lại đúng câu cũ thì trả kết quả cũ. */
export async function replyToOffer(request: FastifyRequest, rawInput: unknown) {
  const { reply, ...input } = ReplyApplicationSchema.parse(rawInput)
  const app = await findOwnApplication(input)
  if (!app) throw notFound(LOOKUP_NOT_FOUND)
  if (app.status !== 'ACCEPTED') throw conflict('Đơn này hiện chưa có lời mời nào để trả lời.')

  const answered = replyOf(app)
  if (answered === reply) return toApplicantView(app)
  if (answered) throw conflict('Bạn đã trả lời lời mời này rồi. Nếu đổi ý, bạn nhắn fanpage cho tụi mình nhé.')
  const now = new Date()
  const dueAt = replyDueOf(app)
  if (dueAt && dueAt < now) throw conflict('Đã qua hạn trả lời rồi. Nếu bạn vẫn muốn tham gia, bạn nhắn fanpage để tụi mình xem còn chỗ không nhé.')

  const saved = await db.$transaction(async (tx) => {
    const { count } = await tx.membershipApplication.updateMany({
      where: { id: app.id, status: 'ACCEPTED', offerReply: null, convertedUserId: null },
      data: { offerReply: reply, offerRepliedAt: now },
    })
    if (count === 0) return false
    await audit(
      request,
      { action: AUDIT_ACTIONS.APPLICATION_REPLY, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, targetType: 'APPLICATION', targetId: app.id, metadata: { reply } },
      tx,
    )
    return true
  })
  // Bấm hai lần liền nhau: lượt sau đọc lại, thấy đúng câu mình vừa gửi thì vẫn là thành công.
  const latest = saved ? { ...app, offerReply: reply } : await findOwnApplication(input)
  if (!latest || replyOf(latest) !== reply) throw conflict('Bạn đã trả lời lời mời này rồi. Nếu đổi ý, bạn nhắn fanpage cho tụi mình nhé.')
  return toApplicantView(latest)
}

// ─── ADMIN SERVICES (R5) ────────────────────────────────────────────────────────

export const APPLICATION_VALID_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  NEW: ['REVIEWING', 'WITHDRAWN'],
  REVIEWING: ['INTERVIEW', 'WAITLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW: ['WAITLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  WAITLISTED: ['ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  ACCEPTED: [],
  REJECTED: [],
  WITHDRAWN: [],
}

/** Trạng thái là kết quả báo cho ứng viên, và giá trị chốt tương ứng. */
const RESULT_DECISIONS: Partial<Record<ApplicationStatus, ApplicationDecision>> = { ACCEPTED: 'ACCEPT', WAITLISTED: 'WAITLIST', REJECTED: 'REJECT' }

export const STALE_APPLICATION = 'Đơn này vừa có người khác sửa. Bạn tải lại để xem bản mới nhé.'

/** Đơn của đợt trong phạm vi người xem, kèm bộ lọc của danh sách. */
async function applicationFilter(
  scope: Prisma.MembershipApplicationWhereInput,
  roundId: string,
  { status, departmentId, search, ids }: { status?: ApplicationStatus | undefined; departmentId?: string | undefined; search?: string | undefined; ids?: string[] | undefined },
): Promise<Prisma.MembershipApplicationWhereInput> {
  return {
    recruitmentRoundId: roundId,
    ...(status ? { status } : {}),
    AND: [
      scope,
      departmentId ? { desiredDepartmentId: departmentId } : {},
      search ? { id: { in: await idsWith(Prisma.sql`membership_applications t`, Prisma.sql`concat_ws(' ', t."applicantName", t."applicantEmail", t."studentId")`, search) } } : {},
      ids ? { id: { in: ids } } : {},
    ],
  }
}

export const personSelect = { select: { id: true, fullName: true, avatarUrl: true } } as const

/** Không có mã hồ sơ: ai cầm mã kèm email là rút đơn, trả lời thay ứng viên được. */
const applicationListSelect = {
  id: true,
  applicantName: true,
  applicantEmail: true,
  phoneNumber: true,
  studentId: true,
  faculty: true,
  major: true,
  cohort: true,
  source: true,
  desiredDepartmentId: true,
  desiredDepartment: { select: { id: true, name: true, code: true } },
  status: true,
  decision: true,
  decidedAt: true,
  decidedDepartment: { select: { id: true, name: true, code: true } },
  resultNotifiedAt: true,
  resultNotifiedBy: { select: { id: true, fullName: true } },
  replyDueAt: true,
  offerReply: true,
  offerRepliedAt: true,
  offerRepliedBy: { select: { id: true, fullName: true } },
  convertedUserId: true,
  submittedAt: true,
  updatedAt: true,
} satisfies Prisma.MembershipApplicationSelect

export const interviewSelect = {
  id: true,
  startAt: true,
  endAt: true,
  mode: true,
  location: true,
  onlineUrl: true,
  status: true,
  previousStartAt: true,
  rescheduleRequest: true,
  invitedAt: true,
  updatedAt: true,
} satisfies Prisma.InterviewSelect

/**
 * API 1: Danh sách hồ sơ đợt tuyển (POST /admin/recruitment/:id/applications/search), dùng chung cho ba tab Xét đơn, Phỏng
 * vấn, Báo kết quả. Mỗi đơn kèm người mở đơn và lịch hẹn mới nhất; `wholeRound` cho biết người xem thấy cả đợt hay chỉ ban mình.
 */
export async function listAdminApplications(user: AuthUser, roundId: string, rawInput: unknown) {
  const query = AdminApplicationSearchSchema.parse(rawInput ?? {})
  const scope = await applicationScope(user)
  const round = await db.recruitmentRound.findUnique({ where: { id: roundId }, select: { id: true } })
  if (!round) throw notFound()

  const where = await applicationFilter(scope, roundId, query)
  const [total, rows] = await Promise.all([
    db.membershipApplication.count({ where }),
    db.membershipApplication.findMany({
      where,
      ...pageArgs(query),
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      select: {
        ...applicationListSelect,
        statusHistories: {
          where: { fromStatus: 'NEW', toStatus: 'REVIEWING' },
          orderBy: { changedAt: 'desc' },
          take: 1,
          select: { changedBy: { select: { id: true, fullName: true } } },
        },
        interviews: {
          where: { status: { not: 'CANCELLED' } },
          orderBy: { startAt: 'desc' },
          take: 1,
          select: {
            ...interviewSelect,
            assessments: { orderBy: { interviewerId: 'asc' }, select: { interviewerId: true, interviewer: personSelect, recommendation: true, submittedAt: true } },
          },
        },
      },
    }),
  ])
  const items = rows.map(({ statusHistories, interviews: [interview], ...row }) => ({
    ...row,
    openedBy: statusHistories[0]?.changedBy ?? null,
    interview: interview ? { ...interview, assessments: sealAssessments(interview.assessments, user.id) } : null,
  }))
  return { ...toPage(items, total, query), wholeRound: seesWholeRound(scope) }
}

/**
 * API 2: Chi tiết hồ sơ (GET /admin/recruitment/:id/applications/:applicationId): câu trả lời, ghi chú nội bộ, lịch hẹn,
 * phiếu phỏng vấn và lịch sử. Ngoài phạm vi thì 404 (docs/02 §12).
 */
export async function getAdminApplicationById(user: AuthUser, roundId: string, applicationId: string) {
  const application = await db.membershipApplication.findFirst({
    where: { id: applicationId, recruitmentRoundId: roundId, AND: await applicationScope(user) },
    select: {
      ...applicationListSelect,
      recruitmentRoundId: true,
      recruitmentRound: {
        select: {
          id: true, title: true, slug: true, questions: true, interviewQuestions: true, firstMeetingAt: true, replyDueAt: true,
          departments: { select: { id: true, name: true, code: true } },
        },
      },
      skills: true,
      experience: true,
      answers: true,
      internalNote: true,
      reviewedBy: { select: { id: true, fullName: true } },
      reviewedAt: true,
      convertedUser: { select: { id: true, fullName: true } },
      convertedAt: true,
      statusHistories: {
        orderBy: { changedAt: 'desc' },
        select: { id: true, fromStatus: true, toStatus: true, reason: true, changedBy: { select: { id: true, fullName: true } }, changedAt: true },
      },
      interviews: {
        where: { status: { not: 'CANCELLED' } },
        orderBy: { startAt: 'desc' },
        select: {
          ...interviewSelect,
          assessments: {
            orderBy: { interviewerId: 'asc' },
            select: { interviewerId: true, interviewer: personSelect, answers: true, recommendation: true, comment: true, submittedAt: true },
          },
        },
      },
    },
  })
  if (!application) throw notFound()
  const messages = await interviewMessages(application.interviews.map(({ id }) => id))
  return {
    ...application,
    interviews: application.interviews.map((interview) => ({
      ...interview,
      message: messages.get(interview.id) ?? null,
      assessments: sealAssessments(interview.assessments, user.id),
    })),
  }
}

const NOTE_SITTING_MS = 15 * 60_000

/**
 * API 3: Lưu ghi chú nội bộ (PATCH /admin/recruitment/:id/applications/:applicationId/review), kèm người sửa và lúc sửa.
 * `updatedAt` cũ thì 409 (STATE-09); chữ không đổi thì không ghi gì.
 */
export async function updateApplicationReview(
  request: FastifyRequest,
  roundId: string,
  applicationId: string,
  rawBody: unknown,
  user: AuthUser,
) {
  const body = UpdateApplicationReviewSchema.parse(rawBody)
  const application = await db.membershipApplication.findFirst({
    where: { id: applicationId, recruitmentRoundId: roundId, AND: await applicationScope(user) },
    select: { id: true, internalNote: true, reviewedById: true, reviewedAt: true, updatedAt: true },
  })
  if (!application) throw notFound()
  if (new Date(body.updatedAt).getTime() !== application.updatedAt.getTime()) throw conflict(STALE_APPLICATION)

  const { internalNote } = body
  if (internalNote === undefined || internalNote === application.internalNote) return application

  const now = new Date()
  // Ghi chú tự lưu theo từng nhịp gõ, nên một người sửa liền mạch chỉ để lại một dòng nhật ký.
  const sameSitting = application.reviewedById === user.id && !!application.reviewedAt && now.getTime() - application.reviewedAt.getTime() < NOTE_SITTING_MS

  return db.$transaction(async (tx) => {
    const { count } = await tx.membershipApplication.updateMany({
      where: { id: applicationId, updatedAt: application.updatedAt },
      data: { internalNote, reviewedById: user.id, reviewedAt: now },
    })
    if (count === 0) throw conflict(STALE_APPLICATION)

    if (!sameSitting) {
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.APPLICATION_REVIEW,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          targetType: 'APPLICATION',
          targetId: application.id,
          metadata: { field: 'internalNote' },
        },
        tx,
      )
    }
    return tx.membershipApplication.findUniqueOrThrow({
      where: { id: applicationId },
      select: { id: true, internalNote: true, reviewedById: true, reviewedAt: true, updatedAt: true },
    })
  })
}

/**
 * API 4: Chuyển trạng thái hồ sơ (POST /admin/recruitment/:id/applications/:applicationId/status)
 * - Kiểm tra bước chuyển theo PRD 9.2 (BR-16). Bước chuyển sai trả 409.
 * - Kiểm tra quyền (docs/02 §8.1): DEPARTMENT_MANAGER chỉ chuyển trung gian (NEW -> REVIEWING -> INTERVIEW).
 *   Cố chốt kết quả hoặc WITHDRAWN trả 403.
 * - BOARD được chuyển tất cả, chuyển sang WITHDRAWN bắt buộc nhập lý do (reason).
 * - Chống xung đột đồng thời (STATE-09): dùng updateMany với điều kiện status hiện tại và/hoặc updatedAt.
 * - Sang ACCEPTED, WAITLISTED, REJECTED thì ghi luôn kết quả chốt và lúc báo.
 * - Mỗi bước một dòng lịch sử, một email cho ứng viên (QĐ-7, NTF-01); NEW -> REVIEWING không gửi email.
 */
export async function changeApplicationStatus(
  request: FastifyRequest,
  roundId: string,
  applicationId: string,
  rawBody: unknown,
  user: AuthUser,
) {
  const body = ChangeApplicationStatusSchema.parse(rawBody)
  const isBoard = hasRole(user, 'BOARD')
  const application = await db.membershipApplication.findFirst({
    where: { id: applicationId, recruitmentRoundId: roundId, AND: await applicationScope(user) },
    select: {
      id: true,
      status: true,
      decision: true,
      applicantEmail: true,
      desiredDepartmentId: true,
      decidedDepartmentId: true,
      updatedAt: true,
    },
  })
  if (!application) throw notFound()

  const currentStatus = application.status
  const targetStatus = body.status

  // Kiểm tra quyền chuyển trạng thái (docs/02 §8.1):
  // DEPARTMENT_MANAGER chỉ được chuyển trung gian (NEW -> REVIEWING -> INTERVIEW).
  // Nếu Manager cố chốt ACCEPTED, REJECTED hoặc WITHDRAWN -> 403 Forbidden.
  if (!isBoard) {
    const managerAllowedStatuses = ['REVIEWING', 'INTERVIEW']
    if (!managerAllowedStatuses.includes(targetStatus)) {
      throw forbidden('Phần chốt kết quả và rút đơn là của Ban Chủ nhiệm. Bạn nhắn Ban Chủ nhiệm giúp tụi mình nhé.')
    }
  }

  // Đơn mới mà hẹn phỏng vấn hoặc không nhận luôn thì vẫn đi qua Đang xét, đủ hai dòng lịch sử, một email (FLOW-07).
  const steps: ApplicationStatus[] =
    currentStatus === 'NEW' && (targetStatus === 'INTERVIEW' || targetStatus === 'REJECTED') ? ['NEW', 'REVIEWING', targetStatus] : [currentStatus, targetStatus]
  // Bước chuyển theo sơ đồ trạng thái PRD 9.2 (BR-16).
  if (steps.slice(1).some((step, index) => !APPLICATION_VALID_TRANSITIONS[steps[index]!].includes(step))) {
    throw conflict(`Đơn đang ở bước "${APPLICATION_STATUS_LABELS[currentStatus]}" nên chưa chuyển sang "${APPLICATION_STATUS_LABELS[targetStatus]}" được. Bạn tải lại để xem bản mới nhé.`)
  }
  if (application.decision && targetStatus === 'INTERVIEW') {
    throw conflict('Đơn này Ban Chủ nhiệm đã chốt kết quả rồi, nên bạn chưa mời phỏng vấn được. Bạn tải lại để xem bản mới nhé.')
  }

  // Chống xung đột đồng thời (STATE-09)
  const clientTime = new Date(body.updatedAt).getTime()
  const serverTime = application.updatedAt.getTime()
  if (clientTime !== serverTime) {
    throw conflict(STALE_APPLICATION)
  }

  const now = new Date()
  // Đường này báo ứng viên ngay, nên kết quả chốt và lúc báo ghi cùng một lần.
  const decision = RESULT_DECISIONS[targetStatus]
  const departmentId = application.decidedDepartmentId ?? application.desiredDepartmentId
  if (decision === 'ACCEPT' && !departmentId) {
    throw new ZodError([{ code: 'custom', path: ['departmentId'], message: 'Bạn ấy chưa chọn ban. Bạn chốt kết quả kèm ban nhận trước nhé.', input: null }])
  }
  const result = decision && {
    decision,
    decidedDepartmentId: decision === 'REJECT' ? null : departmentId,
    decidedAt: now,
    decidedById: user.id,
    resultNotifiedAt: now,
    resultNotifiedById: user.id,
  }

  return db.$transaction(async (tx) => {
    // Dùng updateMany kèm điều kiện status và updatedAt để chống race condition
    const { count } = await tx.membershipApplication.updateMany({
      where: {
        id: application.id,
        status: currentStatus,
        updatedAt: application.updatedAt,
      },
      // `reviewedBy` là người sửa ghi chú lần cuối, ai chuyển trạng thái thì nằm ở lịch sử.
      data: { status: targetStatus, ...result },
    })

    if (count === 0) {
      throw conflict(STALE_APPLICATION)
    }

    // Tạo dòng lịch sử trạng thái (FLOW-07 bước 6)
    if (steps.length > 2) {
      await tx.applicationStatusHistory.create({
        data: { applicationId: application.id, fromStatus: 'NEW', toStatus: 'REVIEWING', changedById: user.id, changedAt: new Date(now.getTime() - 1) },
      })
    }
    const history = await tx.applicationStatusHistory.create({
      data: {
        applicationId: application.id,
        fromStatus: steps.at(-2)!,
        toStatus: targetStatus,
        reason: body.reason?.trim() || null,
        changedById: user.id,
        changedAt: now,
      },
      include: {
        changedBy: {
          select: { id: true, fullName: true, username: true, avatarUrl: true },
        },
      },
    })

    // Báo ứng viên mọi bước, trừ lúc mở đơn ra đọc (QĐ-7, NTF-01).
    if (targetStatus !== 'REVIEWING') {
      await enqueueEmail(tx, {
        type: 'APPLICATION_STATUS',
        to: application.applicantEmail,
        refType: 'APPLICATION',
        refId: application.id,
        departmentId: application.desiredDepartmentId ?? undefined,
      })
    }

    // Audit log
    const auditAction = decision
      ? AUDIT_ACTIONS.RECRUITMENT_FINALIZE
      : targetStatus === 'WITHDRAWN'
        ? AUDIT_ACTIONS.APPLICATION_WITHDRAW
        : AUDIT_ACTIONS.APPLICATION_STATUS_CHANGE

    await audit(
      request,
      {
        action: auditAction,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        targetType: 'APPLICATION',
        targetId: application.id,
        metadata: {
          fromStatus: currentStatus,
          toStatus: targetStatus,
          reason: body.reason?.trim() || null,
        },
      },
      tx,
    )

    const updatedApp = await tx.membershipApplication.findUniqueOrThrow({
      where: { id: application.id },
      select: { id: true, status: true, updatedAt: true },
    })

    return {
      ...updatedApp,
      history,
    }
  })
}

export const MAX_EXPORT_APPLICATIONS = 5000

/**
 * API 5: Xuất danh sách ứng viên (POST /admin/recruitment/:id/applications/export)
 * - Tích hợp createExport của D6 (RP-17, SEC-09): chống chèn công thức, BOM UTF-8, tạo exportFile bảo vệ.
 * - Đặt giới hạn tối đa MAX_EXPORT_APPLICATIONS dòng.
 * - Phân quyền: BOARD xuất tất cả; DEPARTMENT_MANAGER chỉ xuất hồ sơ ban mình.
 */
export async function exportApplicationsCsv(
  request: FastifyRequest,
  roundId: string,
  rawBody: unknown,
  user: AuthUser,
  context: ExportsContext,
) {
  const query = AdminApplicationExportQuerySchema.parse(rawBody ?? {})
  const scope = await applicationScope(user)
  const round = await db.recruitmentRound.findUnique({ where: { id: roundId }, select: { slug: true } })
  if (!round) throw notFound()

  const apps = await db.membershipApplication.findMany({
    where: await applicationFilter(scope, roundId, query),
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: MAX_EXPORT_APPLICATIONS,
    include: {
      desiredDepartment: { select: { name: true } },
      reviewedBy: { select: { fullName: true } },
      statusHistories: { where: { changedById: { not: null } }, orderBy: { changedAt: 'desc' }, take: 1, select: { changedBy: { select: { fullName: true } } } },
    },
  })

  const statusLabels: Record<string, string> = {
    NEW: 'Đơn mới',
    REVIEWING: 'Đang xem',
    INTERVIEW: 'Phỏng vấn',
    WAITLISTED: 'Dự bị',
    ACCEPTED: 'Đã nhận',
    REJECTED: 'Không nhận',
    WITHDRAWN: 'Đã rút',
  }

  const rows: Record<string, unknown>[] = apps.map((app) => ({
    'Họ và tên': app.applicantName,
    'Email': app.applicantEmail,
    'MSSV': app.studentId,
    'Khoa/Viện': app.faculty ?? '',
    'Ngành': app.major ?? '',
    'Khóa': app.cohort ?? '',
    'Ban mong muốn': app.desiredDepartment?.name ?? '',
    'Kỹ năng': app.skills ?? '',
    'Kinh nghiệm': app.experience ?? '',
    'Trạng thái': statusLabels[app.status] ?? app.status,
    'Ghi chú nội bộ': app.internalNote ?? '',
    'Người xét gần nhất': (app.statusHistories[0]?.changedBy ?? app.reviewedBy)?.fullName ?? '',
    'Thời gian nộp': formatVnDateTime(app.submittedAt),
    'Cập nhật lần cuối': formatVnDateTime(app.updatedAt),
  }))

  const filename = `apc-ung-tuyen-${round.slug}.csv`
  const exportFile = await createExport(
    request,
    {
      kind: 'recruitment',
      filename,
      rows,
    },
    context,
  )

  return {
    id: exportFile.id,
    status: exportFile.status,
    filename: exportFile.filename,
    expiresAt: exportFile.expiresAt.toISOString(),
    rowCount: rows.length,
  }
}

// ─── CHUYỂN HỒ SƠ THÀNH THÀNH VIÊN (R6, FLOW-08, BR-06, STATE-03) ────────────

/** Đơn cũ chưa có cột số Zalo: lấy trong câu trả lời có khóa là số điện thoại. */
function phoneInAnswers(answers: Prisma.JsonValue) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return null
  const found = Object.entries(answers).find(([key, value]) => /phone|sdt|dien_thoai/i.test(key) && typeof value === 'string' && value.trim())
  return (found?.[1] as string | undefined)?.trim() ?? null
}

const memberSelect = { id: true, username: true, fullName: true, email: true } as const

/**
 * Tạo tài khoản cho bạn đã nhận lời (POST .../applications/:applicationId/convert): ban, số Zalo và thông tin sinh viên
 * lấy từ đơn. Gọi lại thì trả tài khoản đã có, không kèm mật khẩu. Email hoặc MSSV đã thuộc thành viên khác thì 409.
 * Mật khẩu tạm chỉ hiện MỘT LẦN trong phản hồi này (STATE-03).
 */
export async function convertApplicationToMember(request: FastifyRequest, roundId: string, applicationId: string) {
  const now = new Date()
  return db.$transaction(async (tx) => {
    // Khóa dòng đơn: hai người cùng bấm thì người sau thấy tài khoản đã có.
    await tx.$queryRaw`SELECT id FROM "membership_applications" WHERE id = ${applicationId} FOR UPDATE`
    const application = await tx.membershipApplication.findFirst({ where: { id: applicationId, recruitmentRoundId: roundId } })
    if (!application) throw notFound()

    if (application.convertedUserId) {
      return { alreadyConverted: true, user: await tx.user.findUnique({ where: { id: application.convertedUserId }, select: memberSelect }) }
    }
    if (application.status !== 'ACCEPTED') throw conflict('Bạn ấy chưa được báo nhận nên chưa tạo tài khoản được.')
    if (application.offerReply !== 'JOIN') throw conflict('Bạn ấy chưa trả lời đồng ý. Bạn ghi câu trả lời trước rồi tạo tài khoản nhé.')

    const existing = await tx.user.findFirst({
      where: { OR: [{ email: application.applicantEmail.toLowerCase() }, { studentId: application.studentId }] },
      select: memberSelect,
    })
    if (existing) throw conflict(`Email hoặc MSSV này đã thuộc tài khoản của ${existing.fullName}.`, { existingUserId: existing.id })

    const { user, temporaryPassword } = await createAccount(
      tx,
      request,
      {
        email: application.applicantEmail,
        fullName: application.applicantName,
        departmentId: application.decidedDepartmentId ?? application.desiredDepartmentId,
      },
      now,
    )

    const skills = (application.skills ?? '').split(/[,;\n]+/).map((skill) => skill.trim()).filter(Boolean)
    const phoneNumber = application.phoneNumber ?? phoneInAnswers(application.answers)
    const created = await tx.user.update({
      where: { id: user.id },
      data: {
        studentId: application.studentId,
        faculty: application.faculty,
        major: application.major,
        cohort: application.cohort,
        joinedAt: now,
        ...(phoneNumber ? { phoneNumber } : {}),
        ...(skills.length > 0 ? { skills } : {}),
      },
      select: memberSelect,
    })
    await tx.membershipApplication.update({ where: { id: application.id }, data: { convertedUserId: user.id, convertedAt: now } })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.APPLICATION_CONVERT_USER,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        targetType: 'APPLICATION',
        targetId: application.id,
        metadata: { userId: user.id, username: user.username },
      },
      tx,
    )
    return { alreadyConverted: false, user: created, temporaryPassword }
  })
}
