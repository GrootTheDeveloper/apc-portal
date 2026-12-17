import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import type { QuestionType, RecruitmentQuestion } from '../../recruitment/types'
import { fromVnDatetimeInput } from '../../../lib/format'

type AboutData = {
  departments: { id: string; name: string }[]
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'đoạn ngắn',
  long_text: 'đoạn dài',
  single_choice: 'một lựa chọn',
  multiple_choice: 'nhiều lựa chọn',
}

export function AdminRecruitmentNewPage() {
  const navigate = useNavigate()
  const { data: aboutData, loading: loadingAbout, error: errorAbout, reload: reloadAbout } = useApi<AboutData>('/public/about')
  const departments = aboutData?.departments ?? []

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [audience, setAudience] = useState('')
  const [requirements, setRequirements] = useState('')
  const [opensAt, setOpensAt] = useState('')
  const [closesAt, setClosesAt] = useState('')
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([])
  const [questions, setQuestions] = useState<RecruitmentQuestion[]>([])

  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Tự động sinh slug từ tiêu đề
  function handleTitleChange(val: string) {
    setTitle(val)
    const autoSlug = val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
    setSlug(autoSlug)
  }

  function toggleDept(id: string) {
    setSelectedDeptIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id],
    )
  }

  // Thêm câu hỏi
  function addQuestion(type: QuestionType) {
    const qId = crypto.randomUUID()
    const newQ: RecruitmentQuestion = {
      id: qId,
      type,
      label: '',
      required: false,
      options: type === 'single_choice' || type === 'multiple_choice'
        ? [{ id: `opt_${crypto.randomUUID()}_1`, label: 'Lựa chọn 1' }]
        : [],
    }
    setQuestions([...questions, newQ])
  }

  function removeQuestion(index: number) {
    setQuestions(questions.filter((_, i) => i !== index))
  }

  function updateQuestion(index: number, patch: Partial<RecruitmentQuestion>) {
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)))
  }

  function addOption(qIndex: number) {
    const q = questions[qIndex]
    if (!q) return
    const newOpts = [...(q.options || []), { id: crypto.randomUUID(), label: `Lựa chọn ${(q.options?.length || 0) + 1}` }]
    updateQuestion(qIndex, { options: newOpts })
  }

  function removeOption(qIndex: number, optId: string) {
    const q = questions[qIndex]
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

      const res = await api<{ id: string }>('/admin/recruitment', {
        method: 'POST',
        body: payload,
      })
      navigate(`/admin/recruitment/${res.id}`)
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message)
      } else {
        setErrorMessage('Đã có lỗi xảy ra. Vui lòng thử lại.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main>
      <h1 className="sr-only">Tạo đợt tuyển thành viên mới</h1>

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
              Tiêu đề đợt tuyển *
              <input
                type="text"
                required
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="VD: Tuyển thành viên Gen 5 - Khơi nguồn sáng tạo"
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Slug đường dẫn *
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="VD: tuyen-thanh-vien-gen-5"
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
              Thời gian đóng nhận đơn *
              <input
                type="datetime-local"
                required
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className={`${labelClass} admin-wide`}>
              Mô tả ngắn *
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Giới thiệu mục tiêu của đợt tuyển..."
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
                placeholder="VD: Sinh viên trường UMT khóa 2024 - 2026..."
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
                placeholder="VD: Đam mê lập trình, cam kết tham gia sinh hoạt..."
                className={inputClass}
              />
            </label>
          </div>
        </AdminPanel>

        <AdminPanel>
          <h2 className="admin-h2">Ban chuyên môn tuyển đợt này * (chọn ít nhất một)</h2>
          <AsyncState
            loading={loadingAbout}
            error={errorAbout}
            empty={departments.length === 0}
            emptyText="Không tìm thấy danh sách ban chuyên môn."
            onRetry={reloadAbout}
          >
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
          </AsyncState>
        </AdminPanel>

        <AdminPanel
          filters={<h2 className="self-center text-[16px] font-extrabold">Câu hỏi bổ sung của biểu mẫu ({questions.length})</h2>}
          actions={
            <>
              <Button type="button" variant="outline" onClick={() => addQuestion('short_text')}>
                + Đoạn ngắn
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('long_text')}>
                + Đoạn dài
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('single_choice')}>
                + 1 Lựa chọn
              </Button>
              <Button type="button" variant="outline" onClick={() => addQuestion('multiple_choice')}>
                + Nhiều lựa chọn
              </Button>
            </>
          }
        >
          {questions.length === 0 ? (
            <p className="admin-body text-muted">Chưa có câu hỏi bổ sung nào. Hãy bấm các nút trên để thêm câu hỏi nếu cần.</p>
          ) : (
            <ol className="divide-y divide-[#d5dde8]">
              {questions.map((q, qIndex) => (
                <li key={q.id} className="px-3 py-3">
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                    <label className={`${labelClass} min-w-[200px] flex-1`}>
                      Câu {qIndex + 1}: {QUESTION_TYPE_LABELS[q.type]} *
                      <input
                        type="text"
                        required
                        value={q.label}
                        onChange={(e) => updateQuestion(qIndex, { label: e.target.value })}
                        placeholder="Nhập nội dung câu hỏi..."
                        className={inputClass}
                      />
                    </label>
                    <label className="flex min-h-[38px] cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) => updateQuestion(qIndex, { required: e.target.checked })}
                        className="h-4 w-4 accent-ink"
                      />
                      Bắt buộc trả lời
                    </label>
                    <Button type="button" variant="outline" onClick={() => removeQuestion(qIndex)}>
                      Xóa câu hỏi
                    </Button>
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
                          {(q.options?.length ?? 0) > 1 && (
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
              ))}
            </ol>
          )}
        </AdminPanel>

        <div className="admin-actions mt-2">
          <Link to="/admin/recruitment" className={buttonClass('outline')}>
            Hủy bỏ
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Đang lưu…' : 'Lưu bản nháp'}
          </Button>
        </div>
      </form>
    </main>
  )
}
