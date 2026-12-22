import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import type { QuestionType, RecruitmentQuestion } from '../../recruitment/types'
import { fromVnDatetimeInput } from '../../../lib/format'
import { QuestionOptions } from './QuestionOptions'
import { newQuestion, questionsPayload } from './questions'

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
  const errors = useFormErrors()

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
    errors.edited('slug')
  }

  function toggleDept(id: string) {
    setSelectedDeptIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id],
    )
  }

  // Thêm câu hỏi
  function addQuestion(type: QuestionType) {
    setQuestions([...questions, newQuestion(type)])
  }

  function removeQuestion(index: number) {
    setQuestions(questions.filter((_, i) => i !== index))
    // Các câu sau đổi số thứ tự nên lỗi cũ không còn đúng chỗ.
    errors.edited('questions')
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

      const res = await api<{ id: string }>('/admin/recruitment', {
        method: 'POST',
        body: payload,
      })
      navigate(`/admin/recruitment/${res.id}`)
    } catch (caught) {
      errors.fail(caught, 'Đã có lỗi xảy ra. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main>
      <h1 className="sr-only">Tạo đợt tuyển thành viên mới</h1>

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
              Tiêu đề đợt tuyển *
              <input
                type="text"
                required
                name="title"
                aria-invalid={!!errors.fields.title}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="VD: Tuyển thành viên Gen 5 - Khơi nguồn sáng tạo"
                className={inputClass}
              />
              <FieldError messages={errors.fields.title} />
            </label>
            <label className={labelClass}>
              Slug đường dẫn *
              <input
                type="text"
                required
                name="slug"
                aria-invalid={!!errors.fields.slug}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="VD: tuyen-thanh-vien-gen-5"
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
              Thời gian đóng nhận đơn *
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
              Mô tả ngắn *
              <textarea
                rows={3}
                required
                name="description"
                aria-invalid={!!errors.fields.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Giới thiệu mục tiêu của đợt tuyển..."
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
                placeholder="VD: Sinh viên trường UMT khóa 2024 - 2026..."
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
                placeholder="VD: Đam mê lập trình, cam kết tham gia sinh hoạt..."
                className={inputClass}
              />
              <FieldError messages={errors.fields.requirements} />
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
          {errors.paths.questions && (
            <p className="admin-body">
              <FieldError messages={errors.paths.questions} />
            </p>
          )}
          {questions.length === 0 ? (
            <p className="admin-body text-muted">Chưa có câu hỏi bổ sung nào. Hãy bấm các nút trên để thêm câu hỏi nếu cần.</p>
          ) : (
            <ol
              className="divide-y divide-[#d5dde8]"
              // Enter khi đang soạn câu hỏi không được lưu cả đợt tuyển còn dở.
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
              }}
            >
              {questions.map((q, qIndex) => (
                <li key={q.id} className="px-3 py-3">
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                    <label className={`${labelClass} min-w-[200px] flex-1`}>
                      Câu {qIndex + 1}: {QUESTION_TYPE_LABELS[q.type]} *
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

                  <QuestionOptions
                    question={q}
                    index={qIndex}
                    errors={errors.paths}
                    onChange={(options) => {
                      updateQuestion(qIndex, { options })
                      // Thêm, xóa lựa chọn thì các lựa chọn sau đổi số thứ tự.
                      if (options.length !== q.options?.length) errors.edited(`questions.${qIndex}.options`)
                    }}
                  />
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
