import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { toVnDatetimeInput, fromVnDatetimeInput } from '../../../lib/format'
import type { QuestionType, RecruitmentQuestion, RecruitmentRound } from '../../recruitment/types'
import { QuestionOptions } from './QuestionOptions'
import { newQuestion, questionsPayload, withType } from './questions'

type AboutData = {
  departments: { id: string; name: string }[]
}


export function AdminRecruitmentEditPage() {
  const { id } = useParams<{ id: string }>()
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(
    id ? `/admin/recruitment/${id}` : null,
  )
  const { data: aboutData } = useApi<AboutData>('/public/about')
  const departments = aboutData?.departments ?? []

  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!round} onRetry={reload} emptyText="Không tìm thấy đợt tuyển.">
        {round && <EditRoundForm round={round} departments={departments} />}
      </AsyncState>
    </main>
  )
}

function EditRoundForm({
  round,
  departments,
}: {
  round: RecruitmentRound
  departments: { id: string; name: string }[]
}) {
  const navigate = useNavigate()

  const [title, setTitle] = useState(round.title)
  const [slug, setSlug] = useState(round.slug)
  const [description, setDescription] = useState(round.description)
  const [audience, setAudience] = useState(round.audience)
  const [requirements, setRequirements] = useState(round.requirements)
  const [opensAt, setOpensAt] = useState(toVnDatetimeInput(round.opensAt))
  const [closesAt, setClosesAt] = useState(toVnDatetimeInput(round.closesAt))
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>(
    round.departments?.map((d) => d.id) ?? [],
  )
  const [questions, setQuestions] = useState<RecruitmentQuestion[]>(round.questions ?? [])
  const originalQuestionIds = new Set((round.questions ?? []).map((q) => q.id))

  const [submitting, setSubmitting] = useState(false)
  const errors = useFormErrors()

  const hasApplications = (round._count?.applications ?? 0) > 0

  function toggleDept(deptId: string) {
    setSelectedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((d) => d !== deptId) : [...prev, deptId],
    )
  }

  function addQuestion(type: QuestionType) {
    setQuestions([...questions, newQuestion(type)])
  }

  function removeQuestion(index: number) {
    setQuestions(questions.filter((_, i) => i !== index))
    // Các câu sau đổi số thứ tự nên lỗi cũ không còn đúng chỗ.
    errors.edited('questions')
  }

  function toggleHideQuestion(index: number) {
    const q = questions[index]
    updateQuestion(index, { hidden: !q.hidden })
  }

  function updateQuestion(index: number, patch: Partial<RecruitmentQuestion>) {
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)

    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim(),
        description: description.trim(),
        audience: audience.trim(),
        requirements: requirements.trim(),
        opensAt: fromVnDatetimeInput(opensAt),
        closesAt: fromVnDatetimeInput(closesAt),
        departmentIds: selectedDeptIds,
        questions: questionsPayload(questions),
      }

      await api(`/admin/recruitment/${round.id}`, {
        method: 'PATCH',
        body: payload,
      })

      navigate(`/admin/recruitment/${round.id}`)
    } catch (caught) {
      errors.fail(caught, 'Không thể cập nhật đợt tuyển. Vui lòng kiểm tra lại thông tin.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <h1 className="sr-only">Sửa đợt tuyển {round.title}</h1>

      {hasApplications && (
        <p className="admin-note admin-note-gold">
          Đợt tuyển đã có {round._count?.applications} hồ sơ nộp: không thể xóa câu hỏi cũ, đổi kiểu câu hỏi hay xóa lựa chọn đã
          có. Bạn có thể ẩn câu hỏi, sửa nhãn câu hỏi hoặc thêm câu hỏi mới.
        </p>
      )}

      {errors.message && (
        <p role="alert" className="admin-note admin-note-red">
          {errors.message}
        </p>
      )}

      <form {...errors.form} onSubmit={handleSubmit} noValidate>
        <AdminPanel>
          <h2 className="admin-h2">Thông tin chung</h2>
          <div className="admin-body admin-form">
            <label className={labelClass}>
              Tên đợt tuyển *
              <input
                type="text"
                required
                name="title"
                aria-invalid={!!errors.fields.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.title} />
            </label>
            <label className={labelClass}>
              Đường dẫn (Slug) *
              <input
                type="text"
                required
                name="slug"
                aria-invalid={!!errors.fields.slug}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.slug} />
            </label>
            <label className={labelClass}>
              Thời gian mở nhận đơn *
              <input
                type="datetime-local"
                required
                name="opensAt"
                aria-invalid={!!errors.fields.opensAt}
                value={opensAt}
                onChange={(e) => setOpensAt(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.opensAt} />
            </label>
            <label className={labelClass}>
              Thời gian kết thúc nhận đơn *
              <input
                type="datetime-local"
                required
                name="closesAt"
                aria-invalid={!!errors.fields.closesAt}
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.closesAt} />
            </label>
            <label className={`${labelClass} admin-wide`}>
              Mô tả tổng quan *
              <textarea
                rows={3}
                required
                name="description"
                aria-invalid={!!errors.fields.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.description} />
            </label>
            <label className={labelClass}>
              Đối tượng tuyển chọn *
              <textarea
                rows={3}
                required
                name="audience"
                aria-invalid={!!errors.fields.audience}
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.audience} />
            </label>
            <label className={labelClass}>
              Yêu cầu & Điều kiện *
              <textarea
                rows={3}
                required
                name="requirements"
                aria-invalid={!!errors.fields.requirements}
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                className={inputClass}
              />
              <FieldError messages={errors.fields.requirements} />
            </label>
          </div>
        </AdminPanel>

        <AdminPanel>
          <h2 className="admin-h2">Các ban chuyên môn tuyển đợt này</h2>
          <div className="admin-body flex flex-wrap gap-x-6 gap-y-2">
            {departments.map((dept) => (
              <label key={dept.id} className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  name="departmentIds"
                  aria-invalid={!!errors.fields.departmentIds}
                  checked={selectedDeptIds.includes(dept.id)}
                  onChange={() => toggleDept(dept.id)}
                  className="h-4 w-4 accent-ink"
                />
                {dept.name}
              </label>
            ))}
            <FieldError messages={errors.fields.departmentIds} />
          </div>
        </AdminPanel>

        <AdminPanel
          filters={<h2 className="self-center text-[16px] font-extrabold">Câu hỏi nghiệp vụ ứng tuyển ({questions.length})</h2>}
          actions={
            <>
              <Button type="button" variant="outline" onClick={() => addQuestion('short_text')}>
                + Văn bản ngắn
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('long_text')}>
                + Đoạn văn dài
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('single_choice')}>
                + Một lựa chọn
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('multiple_choice')}>
                + Nhiều lựa chọn
              </Button>
            </>
          }
        >
          {errors.paths.questions && (
            <p className="admin-body">
              <FieldError messages={errors.paths.questions} />
            </p>
          )}
          {questions.length === 0 ? (
            <p className="admin-body text-muted">Chưa có câu hỏi nào. Nhấn các nút trên để thêm câu hỏi nghiệp vụ.</p>
          ) : (
            <ol
              className="divide-y divide-[#d5dde8]"
              // Enter khi đang soạn câu hỏi không được lưu cả đợt tuyển còn dở.
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
              }}
            >
              {questions.map((q, qIndex) => {
                const isExistingQuestion = hasApplications && originalQuestionIds.has(q.id)
                return (
                  <li key={q.id || qIndex} className={`px-3 py-3 ${q.hidden ? 'opacity-60' : ''}`}>
                    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                      <label className={`${labelClass} min-w-[200px] flex-1`}>
                        Câu {qIndex + 1}: nội dung câu hỏi *
                        <input
                          type="text"
                          required
                          name={`questions.${qIndex}.label`}
                          aria-invalid={!!errors.paths[`questions.${qIndex}.label`]}
                          value={q.label}
                          onChange={(e) => updateQuestion(qIndex, { label: e.target.value })}
                          placeholder="Nhập nội dung câu hỏi..."
                          className={inputClass}
                        />
                        <FieldError messages={errors.paths[`questions.${qIndex}.label`]} />
                      </label>
                      <label className={`${labelClass} w-[170px]`}>
                        Loại câu hỏi
                        <select
                          disabled={isExistingQuestion}
                          value={q.type}
                          onChange={(e) => updateQuestion(qIndex, withType(q, e.target.value as QuestionType))}
                          className={inputClass}
                        >
                          <option value="short_text">Văn bản ngắn</option>
                          <option value="long_text">Đoạn văn dài</option>
                          <option value="single_choice">Một lựa chọn</option>
                          <option value="multiple_choice">Nhiều lựa chọn</option>
                        </select>
                      </label>
                      <label className="flex min-h-[38px] cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={q.required ?? false}
                          onChange={(e) => updateQuestion(qIndex, { required: e.target.checked })}
                          className="h-4 w-4 accent-ink"
                        />
                        Bắt buộc trả lời
                      </label>
                      {isExistingQuestion ? (
                        <Button type="button" variant="outline" onClick={() => toggleHideQuestion(qIndex)}>
                          {q.hidden ? 'Bỏ ẩn' : 'Ẩn câu hỏi'}
                        </Button>
                      ) : (
                        <Button type="button" variant="outline" onClick={() => removeQuestion(qIndex)}>
                          Xóa câu hỏi
                        </Button>
                      )}
                    </div>

                    <QuestionOptions
                      question={q}
                      index={qIndex}
                      locked={isExistingQuestion}
                      errors={errors.paths}
                      onChange={(options) => {
                        updateQuestion(qIndex, { options })
                        // Thêm, xóa lựa chọn thì các lựa chọn sau đổi số thứ tự.
                        if (options.length !== q.options?.length) errors.edited(`questions.${qIndex}.options`)
                      }}
                    />
                  </li>
                )
              })}
            </ol>
          )}
        </AdminPanel>

        <div className="admin-actions mt-2">
          <Link to={`/admin/recruitment/${round.id}`} className={buttonClass('outline')}>
            Hủy bỏ
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Đang lưu...' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </>
  )
}
