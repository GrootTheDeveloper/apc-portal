import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { PublishBar } from '../../../components/PublishBar'
import { QuestionField } from '../../../components/QuestionField'
import { SortHandle } from '../../../components/SortHandle'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { moveItem } from '../../../lib/moveItem'
import { type InterviewQuestion, MAX_PER_DEPARTMENT, type Question, QUESTION_TYPES, type QuestionType, visibleQuestions } from '../../../lib/questions'
import type { AdminRecruitmentRound } from '../../recruitment/types'
import { QuestionEditor } from './QuestionEditor'
import { countFor, fullDepartmentName, newOption, newQuestion, questionChanges, questionProblem, roundDialogLink, SUGGESTIONS, withMissing } from './questions'
import { useQuestionsDraft } from './useQuestionsDraft'

/** Sửa câu hỏi của đơn: tự lưu bản đang soạn, "Đưa lên web" thì khách mới thấy. Đợt nháp thì quay lại hộp mở đợt. */
export function QuestionsPage() {
  const { id } = useParams<{ id: string }>()
  const { data: round, loading, error, reload } = useApi<AdminRecruitmentRound>(id ? `/admin/recruitment/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {round && <Editor key={round.id} round={round} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function Editor({ round, reload }: { round: AdminRecruitmentRound; reload: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { questions, setQuestions, interview, setInterview, save, publish } = useQuestionsDraft(round)
  const [openId, setOpenId] = useState<string | null>(null)
  const previous = useApi<AdminRecruitmentRound>(round.previousRound ? `/admin/recruitment/${round.previousRound.id}` : null).data

  const draft = round.status === 'DRAFT'
  const published = draft ? [] : round.questions
  const changes = questionChanges(published, questions)
  /** câu đang có trên web khi đợt đã có đơn */
  const online = new Map((round._count.applications > 0 ? published : []).map((question) => [question.id, question]))
  const audiences = round.departments.map((department) => ({ id: department.id, name: fullDepartmentName(department.name), full: countFor(questions, department.id) >= MAX_PER_DEPARTMENT }))
  const opened = questions.find((question) => question.id === openId)

  const insert = (question: Question, at: number) => setQuestions((items) => [...items.slice(0, at), question, ...items.slice(at)])
  const change = (next: Question) => setQuestions((items) => items.map((item) => (item.id === next.id ? next : item)))
  function add(question: Question, at = questions.length) {
    insert(question, at)
    setOpenId(question.id)
  }
  function copy(question: Question) {
    const full = question.departmentId && countFor(questions, question.departmentId) >= MAX_PER_DEPARTMENT
    const twin = { ...question, id: crypto.randomUUID(), options: question.options?.map(({ label }) => ({ ...newOption(), label })), hidden: false, departmentId: full ? null : question.departmentId }
    add(twin, questions.indexOf(question) + 1)
  }
  function remove(question: Question) {
    if (online.has(question.id)) return change({ ...question, hidden: !question.hidden })
    const at = questions.indexOf(question)
    setQuestions(questions.filter((item) => item !== question))
    toast('Đã xóa câu hỏi', { label: 'Hoàn tác', onClick: () => insert(question, at) })
  }
  function copyPrevious() {
    // Câu riêng của ban không mở tuyển, hoặc của ban đã đủ câu, thì thôi.
    const room = new Map(round.departments.map((department) => [department.id, MAX_PER_DEPARTMENT - countFor(questions, department.id)]))
    const missing = withMissing(questions, previous!.questions).filter(({ departmentId }) => {
      if (!departmentId) return true
      const left = room.get(departmentId) ?? 0
      room.set(departmentId, left - 1)
      return left > 0
    })
    setQuestions([...questions, ...missing])
    toast(missing.length > 0 ? `Đã chép ${missing.length} câu của đợt trước` : 'Các câu của đợt trước đã có đủ ở đây rồi')
  }
  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="font-display text-[31px] font-extrabold leading-tight">Sửa câu hỏi</h1>
        <PublishBar
          save={save}
          previewTo={`/admin/recruitment/${round.id}/preview`}
          label={draft ? 'Quay lại mở đợt' : 'Đưa lên web'}
          direct={draft}
          changes={changes}
          blocked={draft ? undefined : (questionProblem(questions) ?? (changes.length === 0 ? 'Đơn trên web đang giống bản này.' : undefined))}
          onPublish={async () => {
            if (draft) return void navigate(roundDialogLink(round.id, 'questions'))
            await publish()
            reload()
            toast('Câu hỏi mới đã lên web')
          }}
        />
      </div>

      <div className="flex items-start gap-[22px] max-lg:flex-col max-lg:items-stretch">
        <div className="grid min-w-0 flex-1 gap-3.5">
          <p className="flex items-center gap-2.5 rounded-[10px] border border-dashed border-[#9fb0c6] px-3.5 py-3 text-muted">
            <Icon name="lock" className="text-[20px]" />
            <span>
              <b className="text-ink">Luôn có sẵn:</b> họ tên, email sinh viên UMT, MSSV, khóa, ngành, số Zalo, ban muốn vào và ô đồng ý
            </span>
          </p>

          <div>
            {questions.length === 0 && <p className="rounded-[10px] bg-soft px-3.5 py-4 text-center font-bold">Đơn chưa có câu hỏi thêm. Bạn chọn một kiểu câu ở dưới để bắt đầu nhé.</p>}
            <ol className="grid gap-2">
              {questions.map((question, index) => (
                <QuestionEditor
                  key={question.id}
                  question={question}
                  position={index + 1}
                  open={question.id === openId}
                  locked={online.has(question.id)}
                  lockedOptions={new Set(online.get(question.id)?.options?.map((option) => option.id))}
                  audiences={audiences}
                  onOpen={() => setOpenId(question.id)}
                  onChange={change}
                  onMove={(by) => setQuestions((items) => moveItem(items, question.id, by))}
                  onCopy={() => copy(question)}
                  onRemove={() => remove(question)}
                />
              ))}
            </ol>
            <p className="mt-2 text-[14.5px] text-muted">
              Mỗi ban có tối đa {MAX_PER_DEPARTMENT} câu hỏi riêng, và chỉ những bạn chọn ban đó mới thấy. Bạn nên giữ cả đơn gọn để điền trong khoảng 3 phút.
            </p>
          </div>

          <section className="rounded-xl bg-soft px-4 py-3.5">
            <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
              <h2 className="font-extrabold">Thêm câu hỏi</h2>
              {previous && (
                <Button type="button" variant="text" onClick={copyPrevious}>
                  <Icon name="content_copy" className="text-[20px]" />
                  Chép câu hỏi đợt trước
                </Button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-[7px] sm:grid-cols-6">
              {Object.entries(QUESTION_TYPES).map(([type, { label, icon }]) => (
                <button key={type} type="button" onClick={() => add(newQuestion(type as QuestionType))} className="grid min-h-[66px] place-content-center justify-items-center gap-0.5 rounded-[10px] bg-paper text-[14.5px] font-bold hover:bg-apc-blue-pale">
                  <Icon name={icon} className="text-[23px] text-apc-blue" />
                  {label}
                </button>
              ))}
            </div>
            <Suggestions questions={questions} onAdd={add} />
          </section>

          <InterviewSection questions={interview} setQuestions={setInterview} previous={previous?.interviewQuestions} />
        </div>

        <PhonePreview questions={visibleQuestions(questions, opened?.departmentId)} departments={round.departments} />
      </div>
    </>
  )
}

function Suggestions({ questions, onAdd }: { questions: readonly Question[]; onAdd: (question: Question) => void }) {
  const left = SUGGESTIONS.filter((suggestion) => !questions.some((question) => question.label.trim() === suggestion.label))
  if (left.length === 0) return null
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-[7px]">
      <span className="text-[15px] font-bold">Câu chung gợi ý sẵn</span>
      {left.map((suggestion) => (
        <button key={suggestion.label} type="button" onClick={() => onAdd(newQuestion(suggestion.type, suggestion))} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-paper px-3.5 text-left text-[15.5px] font-bold hover:bg-apc-blue-pale">
          <Icon name="add" className="text-[20px]" />
          {suggestion.label}
        </button>
      ))}
    </div>
  )
}

type InterviewSectionProps = { questions: InterviewQuestion[]; setQuestions: (update: (items: InterviewQuestion[]) => InterviewQuestion[]) => void; previous: InterviewQuestion[] | undefined }

function InterviewSection({ questions, setQuestions, previous }: InterviewSectionProps) {
  const toast = useToast()
  const list = useRef<HTMLOListElement>(null)
  const focusId = useRef<string | null>(null)
  useEffect(() => {
    if (!focusId.current) return
    list.current?.querySelector<HTMLTextAreaElement>(`[data-question="${focusId.current}"]`)?.focus()
    focusId.current = null
  }, [questions.length])

  const insert = (question: InterviewQuestion, at: number) => setQuestions((items) => [...items.slice(0, at), question, ...items.slice(at)])
  function addAt(at: number) {
    const question = { id: crypto.randomUUID(), label: '' }
    focusId.current = question.id
    insert(question, at)
  }
  function remove(question: InterviewQuestion, at: number) {
    setQuestions((items) => items.filter((item) => item.id !== question.id))
    toast('Đã xóa câu phỏng vấn', { label: 'Hoàn tác', onClick: () => insert(question, at) })
  }
  function copyPrevious() {
    const missing = withMissing(questions, previous!)
    setQuestions((items) => [...items, ...missing])
    toast(missing.length > 0 ? `Đã chép ${missing.length} câu phỏng vấn` : 'Các câu của đợt trước đã có đủ ở đây rồi')
  }

  return (
    <section className="rounded-xl border border-[var(--line)] px-4 py-3">
      <div className="mb-2.5 flex items-center justify-between gap-4 max-sm:flex-wrap">
        <div>
          <h2 className="font-display text-[21px] font-bold leading-tight">Câu hỏi phỏng vấn</h2>
          <p className="text-[14.5px] text-muted">Các bạn nộp đơn sẽ không thấy phần này. Khi phỏng vấn, mỗi câu hỏi sẽ có một ô để bạn ghi chú ngắn.</p>
        </div>
        {!!previous?.length && (
          <Button type="button" variant="outline" onClick={copyPrevious}>
            <Icon name="content_copy" className="text-[20px]" />
            Chép từ đợt trước
          </Button>
        )}
      </div>
      <ol ref={list}>
        {questions.map((question, index) => (
          <li key={question.id} className="flex items-center border-t border-[var(--line)] data-[dragging]:bg-apc-blue-pale">
            <SortHandle label={`Dời câu phỏng vấn ${index + 1}`} onMove={(by) => setQuestions((items) => moveItem(items, question.id, by))} />
            <textarea
              rows={1}
              data-question={question.id}
              aria-label={`Câu phỏng vấn ${index + 1}`}
              placeholder="Bạn muốn hỏi gì khi gặp nhau?"
              maxLength={500}
              value={question.label}
              onChange={(event) => setQuestions((items) => items.map((item) => (item.id === question.id ? { ...item, label: event.target.value.replace(/\n/g, ' ') } : item)))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                if (question.label.trim()) addAt(index + 1)
              }}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-md bg-transparent px-1 py-2.5 font-bold leading-normal [field-sizing:content] focus-visible:outline-offset-[-2px]"
            />
            <button type="button" aria-label={`Xóa câu phỏng vấn ${index + 1}`} title="Xóa" className="grid h-11 w-10 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink" onClick={() => remove(question, index)}>
              <Icon name="delete" className="text-[20px]" />
            </button>
          </li>
        ))}
      </ol>
      <Button type="button" variant="text" onClick={() => addAt(questions.length)}>
        <Icon name="add" className="text-[20px]" />
        Thêm câu hỏi
      </Button>
    </section>
  )
}

/** Phần câu hỏi của đơn như bạn nộp đơn thấy trên điện thoại; bấm thử được, không lưu gì. */
function PhonePreview({ questions, departments }: { questions: readonly Question[]; departments: readonly { id: string; name: string }[] }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const departmentName = (id: string) => fullDepartmentName(departments.find((department) => department.id === id)?.name ?? 'này')
  return (
    <aside aria-labelledby="phone-preview" className="shrink-0 lg:sticky lg:top-[70px] lg:w-[340px]">
      <h2 id="phone-preview" className="mb-2 flex items-center gap-[7px] font-extrabold">
        <Icon name="smartphone" className="text-[20px] text-apc-blue" />
        Hiển thị với bạn nộp đơn
      </h2>
      <div className="mx-auto max-w-[340px] overflow-hidden rounded-[30px] border-8 border-ink bg-paper">
        <div className="overflow-y-auto max-lg:max-h-[640px] lg:max-h-[calc(100dvh-140px)]">
          <img src="/assets/home/photos/training.jpg" alt="" className="h-[92px] w-full object-cover" />
          <div className="px-[15px] pb-[18px] pt-3.5 text-[15px]">
            <p className="font-display text-[24px] font-extrabold leading-[1.05]">Bạn kể tụi mình nghe một chút nhé</p>
            <div className="mb-3.5 mt-2 h-[9px] overflow-hidden rounded-full bg-[#dde4ee]">
              <div className="h-full w-2/3 rounded-full bg-apc-blue" />
            </div>
            <div className="grid gap-[15px]">
              {questions.map((question) => (
                <QuestionField
                  key={`${question.id}:${question.type}`}
                  question={question}
                  value={answers[question.id]}
                  onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
                  note={question.departmentId && `Câu hỏi riêng của ${departmentName(question.departmentId)}`}
                />
              ))}
              <span aria-hidden className="mb-1 grid min-h-[50px] place-items-center rounded-xl bg-apc-red text-[17px] font-extrabold text-paper shadow-[0_4px_0_#9A2A16]">
                Gửi đơn
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
