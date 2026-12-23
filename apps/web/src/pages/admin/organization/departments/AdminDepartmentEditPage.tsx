import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { departmentLabel } from '../../../../lib/documents'
import type { AdminDepartment } from '../types'

const LIST = '/admin/organization/departments'
const MAX_DESCRIPTION = 120

/** Hộp Thêm ban và Sửa ban. */
export function AdminDepartmentEditPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<AdminDepartment>(id ? `${LIST}/${id}` : null)
  if (!id) return <DepartmentForm />
  return (
    <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
      {data && <DepartmentForm initial={data} />}
    </AsyncState>
  )
}

const hintClass = 'text-[14.5px] font-normal text-muted'

function DepartmentForm({ initial }: { initial?: AdminDepartment }) {
  const navigate = useNavigate()
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  const [description, setDescription] = useState(initial?.description ?? '')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<'name' | 'description' | 'zaloGroupUrl' | 'jobDescriptionUrl', string>
    // Chỉ gửi ô đã đổi, để không đè lên phần người khác vừa sửa.
    const changed = Object.fromEntries(Object.entries(values).filter(([key, value]) => value.trim() !== ((initial?.[key as keyof typeof values] ?? '') as string)))
    setPending(true)
    try {
      if (!initial) await api(LIST, { body: values })
      else if (Object.keys(changed).length > 0) await api(`${LIST}/${initial.id}`, { method: 'PATCH', body: changed })
      navigate(LIST)
      toast(initial ? `Đã lưu ${departmentLabel(values.name.trim())}` : `Đã thêm ${departmentLabel(values.name.trim())}`)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  const { fields } = errors
  const leaders = initial?.leaders ?? []
  // Ban có hai trưởng ban thì hộp Giao vai thay người giữ lâu hơn, đứng đầu danh sách.
  const leaving = leaders[0]?.fullName.trim().split(/\s+/).at(-1)

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate>
      {initial && <ModalTitle>{`Sửa ${departmentLabel(initial.name)}`}</ModalTitle>}
      <div className="grid gap-4 px-2 pb-4">
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red !mb-0">
            {errors.message}
          </p>
        )}
        <label className={labelClass}>
          Tên ban
          <input name="name" className={inputClass} defaultValue={initial?.name} autoComplete="off" aria-invalid={!!fields.name} readOnly={pending} />
          <FieldError messages={fields.name} />
        </label>
        <label className={labelClass}>
          Mô tả hiện trên web
          <span className={`${hintClass} ${description.length > MAX_DESCRIPTION ? '!text-apc-red-deep' : ''}`}>
            {description.length} trên {MAX_DESCRIPTION} ký tự, bạn viết ngắn gọn nhé.
          </span>
          <textarea
            name="description"
            rows={4}
            className={`${inputClass} resize-y`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            aria-invalid={!!fields.description}
            readOnly={pending}
          />
          <FieldError messages={fields.description} />
        </label>
        {initial && (
          <div className="grid gap-[5px]">
            <p className="text-[15.5px] font-extrabold">Trưởng ban</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[9px] px-3 py-2 shadow-[inset_0_0_0_1.5px_#081F3D]">
              {leaders.map((leader) => (
                <span key={leader.id} className="flex min-w-0 items-center gap-2.5 font-bold">
                  <PersonAvatar name={leader.fullName} src={leader.avatarUrl} size={36} />
                  {leader.fullName}
                </span>
              ))}
              {leaders.length === 0 && <span className="text-muted">Chưa có trưởng ban</span>}
              <Link to={`/admin/access-control?grant=DEPARTMENT_MANAGER&at=${initial.id}`} className="tap ml-auto inline-flex min-h-8 items-center font-bold text-apc-blue hover:underline">
                {leaders.length > 0 ? 'Đổi trưởng ban' : 'Chọn trưởng ban'}
              </Link>
            </div>
            <p className={hintClass}>
              Khi bạn bấm {leaders.length > 0 ? 'Đổi trưởng ban' : 'Chọn trưởng ban'}, hộp Giao vai sẽ mở ra.
              {leaving && ` ${leaving} sẽ thôi vai trưởng ban sau khi bạn bấm Giao.`}
            </p>
          </div>
        )}
        <label className={labelClass}>
          Link nhóm Zalo của ban
          <span className={hintClass}>Chỉ các bạn trong ban mới thấy link này.</span>
          <input name="zaloGroupUrl" inputMode="url" className={inputClass} defaultValue={initial?.zaloGroupUrl ?? ''} autoComplete="off" aria-invalid={!!fields.zaloGroupUrl} readOnly={pending} />
          <FieldError messages={fields.zaloGroupUrl} />
        </label>
        <label className={labelClass}>
          Link mô tả công việc
          <input name="jobDescriptionUrl" inputMode="url" className={inputClass} defaultValue={initial?.jobDescriptionUrl ?? ''} autoComplete="off" aria-invalid={!!fields.jobDescriptionUrl} readOnly={pending} />
          <FieldError messages={fields.jobDescriptionUrl} />
        </label>
        {!initial && <p className={hintClass}>Thêm ban xong, bạn mở lại ban này để chọn trưởng ban nhé.</p>}
      </div>
      <div className="admin-actions">
        <ModalCloseButton variant="text" disabled={pending}>
          Quay lại
        </ModalCloseButton>
        <Button type="submit" disabled={pending}>
          <Icon name={initial ? 'check' : 'add'} className="text-[20px]" />
          {pending ? 'Đang lưu…' : initial ? 'Lưu' : 'Thêm ban'}
        </Button>
      </div>
    </form>
  )
}
