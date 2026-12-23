import { type FormEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api } from '../../../../lib/api'
import { audienceBody, type AudienceValue, titleFromFileName, UPLOAD_CATEGORY_ORDER } from '../../../../lib/documents'
import { formatDate } from '../../../../lib/format'
import { AudienceField, FileField, type Uploaded } from '../fields'
import type { DocumentTargets } from '../types'
import { useDocumentDepartments } from '../useDocumentDepartments'

export function AdminDocumentUploadPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const errors = useFormErrors()
  const { board, departments, error: departmentsError, reload } = useDocumentDepartments()
  const targets = useApi<DocumentTargets>('/admin/documents/targets')
  const [file, setFile] = useState<Uploaded | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [chosen, setChosen] = useState<AudienceValue | null>(null)
  const [target, setTarget] = useState('')
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)

  // Trưởng ban chỉ tải được tài liệu của ban, nên chọn sẵn ban đó.
  const audience: AudienceValue = chosen ?? { audience: board ? 'club' : 'department', departmentId: !board && departments[0] ? departments[0].id : '' }

  useUnsaved(!saved && !!(file || title || category))
  // Đợi vẽ xong mới rời trang, để hộp "chưa lưu" biết là đã lưu rồi.
  useEffect(() => {
    if (saved) navigate('/admin/documents', { replace: true })
  }, [saved, navigate])

  function pick(next: Uploaded | null) {
    setFile(next)
    errors.edited('storedFileId')
    if (next) setTitle((current) => current || titleFromFileName(next.name))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file) return errors.reject({ storedFileId: ['Bạn chọn tệp giúp tụi mình nhé.'] })
    if (!title.trim()) return errors.reject({ title: ['Bạn đặt tên cho tài liệu nhé.'] })
    if (!category) return errors.reject({ category: ['Bạn chọn một mục giúp tụi mình nhé.'] })
    if (audience.audience === 'department' && !audience.departmentId) return errors.reject({ departmentId: ['Bạn chọn một ban nhé.'] })
    const [kind, id] = target.split(':')
    setPending(true)
    try {
      await api('/admin/documents', {
        body: {
          title,
          category,
          storedFileId: file.id,
          ...audienceBody(audience),
          eventId: kind === 'event' ? id : null,
          projectId: kind === 'project' ? id : null,
        },
      })
      toast('Đã tải tài liệu lên')
      setSaved(true)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được tài liệu. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <main>
      <Seo title="Tải tài liệu lên" description="Tải tài liệu nội bộ APC." path="/admin/documents/upload" robots="noindex, nofollow" />
      <h1 className="sr-only">Tải tài liệu lên</h1>
      <form {...errors.form} onSubmit={submit} noValidate className="person-box flex flex-col gap-4">
        <FileField value={file} onChange={pick} error={errors.fields.storedFileId} />
        <p className="flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold text-[#6b4700]">
          <Icon name="phone_disabled" className="text-[24px]" />
          Bạn nhớ xóa số điện thoại ở chân trang trước khi tải tài liệu lên nhé.
        </p>
        <label className="flex flex-col gap-1.5 font-extrabold">
          Tên hiển thị cho mọi người
          <input name="title" className={`${inputClass} font-normal`} value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} aria-invalid={!!errors.fields.title} />
          <FieldError messages={errors.fields.title} />
        </label>
        <fieldset tabIndex={-1} aria-invalid={!!errors.fields.category} className="flex flex-col gap-2">
          <legend className="mb-2 font-extrabold">Lưu vào mục nào</legend>
          <div className="flex flex-wrap gap-2">
            {UPLOAD_CATEGORY_ORDER.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                className={pillClass(category === name)}
                onClick={() => {
                  setCategory(name)
                  errors.edited('category')
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <FieldError messages={errors.fields.category} />
        </fieldset>
        <AudienceField
          value={audience}
          onChange={(value) => {
            setChosen(value)
            errors.edited('departmentId')
          }}
          board={board}
          departments={departments}
          hint="Khi bạn chọn Một ban, danh sách các ban sẽ hiện thêm để bạn lựa chọn."
          error={errors.fields.departmentId}
        />
        {departmentsError && (
          <p role="alert" className="admin-note admin-note-red">
            Tụi mình chưa tải được danh sách ban.{' '}
            <button type="button" className="underline" onClick={reload}>
              Thử lại
            </button>
          </p>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="font-extrabold">
            Thuộc buổi hoặc dự án nào <span className="font-normal text-muted">(nếu có)</span>
          </span>
          <span className="text-[14.5px] text-muted">Ai tham gia buổi đó sẽ thấy tài liệu ngay trong trang của buổi</span>
          <select name="eventId" className={inputClass} value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">Không gắn vào đâu</option>
            {!!targets.data?.events.length && (
              <optgroup label="Buổi">
                {targets.data.events.map((event) => (
                  <option key={event.id} value={`event:${event.id}`}>
                    {event.title}, {formatDate(event.startAt)}
                  </option>
                ))}
              </optgroup>
            )}
            {!!targets.data?.projects.length && (
              <optgroup label="Dự án">
                {targets.data.projects.map((project) => (
                  <option key={project.id} value={`project:${project.id}`}>
                    {project.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <FieldError messages={errors.fields.eventId ?? errors.fields.projectId} />
        </label>
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red">
            {errors.message}
          </p>
        )}
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="upload" className="text-[20px]" />
            {pending ? 'Đang tải lên…' : 'Tải lên'}
          </Button>
        </div>
      </form>
    </main>
  )
}
