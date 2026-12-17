import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Button } from '../../../components/Button'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { toVnDatetimeInput, fromVnDatetimeInput } from '../../../lib/format'
import type { QuestionType, RecruitmentQuestion, RecruitmentRound } from '../../recruitment/types'

type AboutData = {
  departments: { id: string; name: string }[]
}


function makeId(): string {
  return crypto.randomUUID()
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const hasApplications = (round._count?.applications ?? 0) > 0

  function toggleDept(deptId: string) {
    setSelectedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((d) => d !== deptId) : [...prev, deptId],
    )
  }

  function addQuestion(type: QuestionType) {
    const qId = makeId()
    const newQ: RecruitmentQuestion = {
      id: qId,
      type,
      label: '',
      required: false,
      options:
        type === 'single_choice' || type === 'multiple_choice'
          ? [{ id: makeId(), label: 'Lựa chọn 1' }]
          : [],
    }
    setQuestions([...questions, newQ])
  }

  function removeQuestion(index: number) {
    const q = questions[index]
    if (hasApplications && originalQuestionIds.has(q.id)) {
      setErrorMessage('Không thể xóa câu hỏi đã có hồ sơ nộp. Bạn có thể chọn Ẩn câu hỏi.')
      return
    }
    setQuestions(questions.filter((_, i) => i !== index))
  }

  function toggleHideQuestion(index: number) {
    const q = questions[index]
    updateQuestion(index, { hidden: !q.hidden })
  }

  function updateQuestion(index: number, patch: Partial<RecruitmentQuestion>) {
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)))
  }

  function addOption(qIndex: number) {
    const q = questions[qIndex]
    const optId = makeId()
    const newOpts = [...(q.options ?? []), { id: optId, label: `Lựa chọn ${(q.options?.length ?? 0) + 1}` }]
    updateQuestion(qIndex, { options: newOpts })
  }

  function removeOption(qIndex: number, optId: string) {
    const q = questions[qIndex]
    if (hasApplications && originalQuestionIds.has(q.id)) {
      setErrorMessage('Không thể xóa lựa chọn của câu hỏi đã có hồ sơ nộp.')
      return
    }
    const newOpts = (q.options ?? []).filter((o) => o.id !== optId)
    updateQuestion(qIndex, { options: newOpts })
  }

  function updateOptionLabel(qIndex: number, optId: string, label: string) {
    const q = questions[qIndex]
    const newOpts = (q.options ?? []).map((o) => (o.id === optId ? { ...o, label } : o))
    updateQuestion(qIndex, { options: newOpts })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrorMessage(null)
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
        questions,
      }

      await api(`/admin/recruitment/${round.id}`, {
        method: 'PATCH',
        body: payload,
      })

      navigate(`/admin/recruitment/${round.id}`)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message)
      } else {
        setErrorMessage('Không thể cập nhật đợt tuyển. Vui lòng kiểm tra lại thông tin.')
      }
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

      {errorMessage && (
        <p role="alert" className="admin-note admin-note-red">
          {errorMessage}
        </p>
      )}

      <form onSubmit={handleSubmit}>
        <AdminPanel>
          <h2 className="admin-h2">Thông tin chung</h2>
          <div className="admin-body admin-form">
            <label className={labelClass}>
              Tên đợt tuyển *
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Đường dẫn (Slug) *
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Thời gian mở nhận đơn *
              <input
                type="datetime-local"
                required
                value={opensAt}
                onChange={(e) => setOpensAt(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Thời gian kết thúc nhận đơn *
              <input
                type="datetime-local"
                required
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={`${labelClass} admin-wide`}>
              Mô tả tổng quan *
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Đối tượng tuyển chọn *
              <textarea
                rows={3}
                required
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Yêu cầu & Điều kiện *
              <textarea
                rows={3}
                required
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                className={inputClass}
              />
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
                  checked={selectedDeptIds.includes(dept.id)}
                  onChange={() => toggleDept(dept.id)}
                  className="h-4 w-4 accent-ink"
                />
                {dept.name}
              </label>
            ))}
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
          {questions.length === 0 ? (
            <p className="admin-body text-muted">Chưa có câu hỏi nào. Nhấn các nút trên để thêm câu hỏi nghiệp vụ.</p>
          ) : (
            <ol className="divide-y divide-[#d5dde8]">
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
                          value={q.label}
                          onChange={(e) => updateQuestion(qIndex, { label: e.target.value })}
                          placeholder="Nhập nội dung câu hỏi..."
                          className={inputClass}
                        />
                      </label>
                      <label className={`${labelClass} w-[170px]`}>
                        Loại câu hỏi
                        <select
                          disabled={isExistingQuestion}
                          value={q.type}
                          onChange={(e) => updateQuestion(qIndex, { type: e.target.value as QuestionType })}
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

                    {/* Các lựa chọn cho trắc nghiệm */}
                    {(q.type === 'single_choice' || q.type === 'multiple_choice') && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {(q.options ?? []).map((opt, optIndex) => (
                          <span key={opt.id} className="flex w-[240px] max-w-full items-center">
                            <input
                              type="text"
                              required
                              aria-label={`Câu ${qIndex + 1}, lựa chọn ${optIndex + 1}`}
                              value={opt.label}
                              onChange={(e) => updateOptionLabel(qIndex, opt.id, e.target.value)}
                              className={inputClass}
                            />
                            {!isExistingQuestion && (
                              <button
                                type="button"
                                aria-label={`Xóa lựa chọn ${optIndex + 1}`}
                                onClick={() => removeOption(qIndex, opt.id)}
                                className="h-9 w-9 shrink-0 text-muted hover:text-apc-red"
                              >
                                ✕
                              </button>
                            )}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => addOption(qIndex)}
                          className="min-h-9 font-bold text-apc-blue hover:underline"
                        >
                          + Thêm lựa chọn
                        </button>
                      </div>
                    )}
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
