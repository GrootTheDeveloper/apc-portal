import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { Button } from '../../../components/Button.js'
import { buttonClass } from '../../../components/buttonClass.js'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { useFormErrors } from '../../../hooks/useFormErrors.js'
import { useUnsaved } from '../../../hooks/useUnsaved.js'
import { api } from '../../../lib/api.js'
import { hasRole } from '../../../lib/auth.js'
import type { AboutData } from '../../about/types.js'
import { ProjectForm } from './ProjectForm.js'
import { createProjectPayload, initialProjectValues, type ProjectFormValues } from './projectTypes.js'

/** PAGE-MGT-PRJ-02 — tạo dự án mới (C4). Dự án tạo ra luôn ở trạng thái Ẩn; công bố làm ở trang sửa. */
export function AdminProjectCreatePage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const navigate = useNavigate()
  const [values, setValues] = useState<ProjectFormValues>(() => initialProjectValues())
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()

  const about = useApi<AboutData>('/public/about')
  const departments = about.data?.departments ?? []

  // Cảnh báo khi rời trang còn thay đổi chưa lưu (STATE-08).
  const dirty = JSON.stringify(values) !== JSON.stringify(initialProjectValues())
  useUnsaved(dirty && !pending)

  const onChange = (patch: Partial<ProjectFormValues>) => {
    setValues((current) => ({ ...current, ...patch }))
    errors.edited(...Object.keys(patch))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    try {
      await api('/admin/content/projects', { method: 'POST', body: createProjectPayload(values, board) })
      navigate('/admin/content/projects')
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(false)
    }
  }

  return (
    <main>
      <h1 className="sr-only">Thêm dự án</h1>

      {errors.message && (
        <p role="alert" className="admin-note admin-note-red">
          {errors.message}
        </p>
      )}

      <form {...errors.form} onSubmit={handleSubmit} noValidate>
        <AdminPanel>
        <ProjectForm
          sidebar={<span className="admin-badge admin-badge-gold">Ẩn</span>}
          values={values}
          onChange={onChange}
          fields={errors.fields}
          disabled={pending}
          board={board}
          departments={departments}
        />

        <div className="admin-actions">
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Tạo dự án'}
          </Button>
          <Link to="/admin/content/projects" className={buttonClass('outline')}>
            Hủy
          </Link>
        </div>
        </AdminPanel>
      </form>
    </main>
  )
}
