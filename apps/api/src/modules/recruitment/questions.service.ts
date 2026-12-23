import type { FastifyRequest } from 'fastify'
import { z, ZodError } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { type InterviewQuestion, type Question, QuestionsSchema } from '../../lib/questions.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { PublishQuestionsSchema, SaveQuestionsDraftSchema } from './validation.js'

type Tx = Prisma.TransactionClient

const question = (id: string, type: Question['type'], label: string, more: Partial<Question> = {}): Question => ({ id, type, label, required: true, options: [], hidden: false, ...more })

/** Bộ có sẵn cho đợt đầu tiên, khi chưa có đợt nào để chép. */
export const DEFAULT_ROUND = {
  description: 'Tụi mình tìm những bạn thích công nghệ, muốn học cùng nhau và làm ra sản phẩm dùng được thật.',
  audience: 'Sinh viên UMT ở mọi khóa, mọi ngành.',
  requirements: 'Bạn chưa biết code cũng không sao, chỉ cần ham học và dành được thời gian cho CLB.',
  questions: [
    question('ly-do', 'long_text', 'Vì sao bạn muốn gia nhập APC?'),
    question('ranh-luc-nao', 'multiple_choice', 'Bạn hay rảnh lúc nào?', {
      options: [
        { id: 'toi-trong-tuan', label: 'Tối trong tuần' },
        { id: 'thu-bay', label: 'Thứ Bảy' },
        { id: 'chu-nhat', label: 'Chủ Nhật' },
      ],
      allowOther: true,
    }),
    question('tu-tin-code', 'scale', 'Bạn thấy mình đang tự tin với việc code ở mức nào?', { lowLabel: 'Chưa biết gì cũng không sao', highLabel: 'Làm được sản phẩm' }),
  ],
  interviewQuestions: [
    { id: 'gioi-thieu', label: 'Bạn giới thiệu một chút về mình, năm nay bạn muốn học gì?' },
    { id: 'clb-khac', label: 'Ngoài APC, bạn còn tham gia CLB nào khác không?' },
    { id: 'muc-code', label: 'Bạn tự thấy mình code ở mức nào?' },
    { id: 'sau-thang-toi', label: 'Trong 6 tháng tới, bạn muốn làm được gì và APC có thể giúp gì cho bạn?' },
    { id: 'clb-tot', label: 'Theo bạn, một CLB tốt sẽ làm việc như thế nào?' },
  ],
}

/** Đợt gần nhất có câu hỏi, để đợt mới chép lại. */
export const findPreviousRound = (client: Tx, where: Prisma.RecruitmentRoundWhereInput = {}) =>
  client.recruitmentRound.findFirst({
    where: { AND: [where, { NOT: { questions: { equals: [] } } }] },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true, description: true, audience: true, requirements: true, questions: true, interviewQuestions: true },
  })

/** Giữ khóa dòng đợt tuyển tới hết giao dịch; `updatedAt` cũ hơn bản đang có thì 409. */
export async function lockRound(tx: Tx, id: string, updatedAt?: string) {
  await tx.$queryRaw`SELECT id FROM "recruitment_rounds" WHERE id = ${id} FOR UPDATE`
  const round = await tx.recruitmentRound.findUnique({ where: { id }, select: { status: true, updatedAt: true } })
  if (!round) throw notFound()
  if (updatedAt && round.updatedAt.getTime() !== new Date(updatedAt).getTime()) {
    throw conflict('Có người vừa sửa đợt này. Bạn tải lại để xem bản mới nhất nhé.')
  }
  return round
}

/** Câu riêng phải thuộc ban đang mở tuyển, nếu không thì chẳng ai thấy câu đó. */
export function checkQuestionDepartments(questions: readonly Question[], departmentIds: readonly string[]) {
  const issues = questions.flatMap((item, index) =>
    item.hidden || !item.departmentId || departmentIds.includes(item.departmentId)
      ? []
      : [{ code: 'custom' as const, path: ['questions', index, 'departmentId'], message: `Câu "${item.label}" dành cho một ban không mở tuyển đợt này. Bạn sửa lại phần Dành cho giúp nhé.`, input: item.departmentId }],
  )
  if (issues.length > 0) throw new ZodError(issues)
}

/** Đợt đã có đơn: không xóa câu, không đổi kiểu, không xóa lựa chọn cũ; chỉ được ẩn (REC-15). */
export function validateQuestionsUpdate(oldQuestions: Question[], newQuestions: Question[]) {
  const kept = new Map(newQuestions.map((item) => [item.id, item]))
  for (const old of oldQuestions) {
    const next = kept.get(old.id)
    if (!next) throw conflict(`Câu "${old.label}" đã có đơn trả lời nên không xóa được, bạn ẩn câu này nhé.`)
    if (next.type !== old.type) throw conflict(`Câu "${old.label}" đã có đơn trả lời nên không đổi kiểu câu được.`)
    const options = new Set(next.options.map((option) => option.id))
    const lost = (old.options ?? []).find((option) => !options.has(option.id))
    if (lost) throw conflict(`Lựa chọn "${lost.label}" của câu "${old.label}" đã có đơn trả lời nên không xóa được.`)
  }
}

/** Bộ câu hỏi sẽ lên web: bản đang soạn nếu có, đã kiểm đủ. Gọi khi đang giữ khóa của đợt. */
export async function questionsToPublish(tx: Tx, id: string): Promise<Question[]> {
  const round = await tx.recruitmentRound.findUniqueOrThrow({
    where: { id },
    select: { questions: true, questionsDraft: true, departments: { select: { id: true } }, _count: { select: { applications: true } } },
  })
  const { questions } = z.object({ questions: QuestionsSchema }).parse({ questions: round.questionsDraft ?? round.questions })
  checkQuestionDepartments(questions, round.departments.map((department) => department.id))
  if (round._count.applications > 0) validateQuestionsUpdate(round.questions as unknown as Question[], questions)
  return questions
}

/** Tự lưu bản đang soạn. Đơn đang mở không đổi cho tới khi đưa lên web; câu phỏng vấn chỉ dùng nội bộ nên lưu thẳng. */
export async function saveQuestionsDraft(id: string, body: unknown) {
  const data = SaveQuestionsDraftSchema.parse(body)
  return db.$transaction(async (tx) => {
    const { status } = await lockRound(tx, id, data.updatedAt)
    if (status === 'ARCHIVED') throw conflict('Đợt này đã lưu trữ nên bạn chỉ có thể xem lại.')

    let interviewQuestions: InterviewQuestion[] = data.interviewQuestions.filter((item) => item.label)
    // Câu đã có người ghi phiếu mà bị xóa thì ẩn đi, để phiếu cũ còn biết mình trả lời câu nào.
    const [current, assessed] = await Promise.all([
      tx.recruitmentRound.findUniqueOrThrow({ where: { id }, select: { interviewQuestions: true } }),
      tx.interviewAssessment.count({ where: { submittedAt: { not: null }, interview: { application: { recruitmentRoundId: id } } } }),
    ])
    if (assessed > 0) {
      const kept = new Set(interviewQuestions.map((item) => item.id))
      const removed = (current.interviewQuestions as unknown as InterviewQuestion[]).filter((item) => !kept.has(item.id))
      interviewQuestions = [...interviewQuestions, ...removed.map((item) => ({ ...item, hidden: true }))]
    }
    return tx.recruitmentRound.update({
      where: { id },
      data: { questionsDraft: data.questions, interviewQuestions },
      select: { updatedAt: true },
    })
  })
}

/** Đưa bản đang soạn lên đơn cho mọi người thấy. */
export async function publishQuestions(request: FastifyRequest, id: string, body: unknown) {
  const { updatedAt } = PublishQuestionsSchema.parse(body)
  return db.$transaction(async (tx) => {
    const { status } = await lockRound(tx, id, updatedAt)
    if (status === 'ARCHIVED') throw conflict('Đợt này đã lưu trữ nên bạn chỉ có thể xem lại.')
    const questions = await questionsToPublish(tx, id)
    const round = await tx.recruitmentRound.update({
      where: { id },
      data: { questions, questionsDraft: Prisma.DbNull },
      select: { questions: true, updatedAt: true },
    })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.RECRUITMENT_PUBLISH_QUESTIONS,
        targetType: 'RecruitmentRound',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { questionCount: questions.length },
      },
      tx,
    )
    return round
  })
}
