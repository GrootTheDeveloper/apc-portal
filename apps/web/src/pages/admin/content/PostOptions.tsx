import { useState } from 'react'

import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import type { Role } from '../../../lib/auth'
import { ROLE_LABEL } from '../members/members.types'
import { AUDIENCE_LABEL, AUDIENCE_ROLES, audienceError, type PostAudience, type PostValues, scopePatch } from './postTypes'

type PostOptionsProps = {
  values: PostValues
  onChange: (patch: Partial<PostValues>) => void
  board: boolean
  /** bài đã đăng thì không đổi được người đọc */
  published: boolean
  fields: Record<string, string[]>
}

const radioRow = 'flex min-h-11 cursor-pointer items-center gap-2.5 font-bold'
const radioClass = 'h-5 w-5 shrink-0 accent-apc-blue'

/** Phần ít dùng của trang soạn: ai đọc được, tên và mô tả trên Google. */
export function PostOptions({ values, onChange, board, published, fields }: PostOptionsProps) {
  const { user } = useAuth()
  const internal = values.scope === 'INTERNAL'
  const [startOpen] = useState(internal)
  const departments = useApi<{ departments: { id: string; name: string }[] }>(board && internal ? '/public/about' : null).data?.departments ?? []
  const missing = audienceError(values)
  const toggleRole = (role: Role) =>
    onChange({ audienceRoles: values.audienceRoles.includes(role) ? values.audienceRoles.filter((other) => other !== role) : [...values.audienceRoles, role] })

  return (
    <details open={startOpen} className="rounded-xl bg-soft px-3.5">
      <summary className="flex min-h-11 cursor-pointer items-center font-extrabold">Thêm tùy chọn</summary>
      <div className="grid gap-4 pb-4">
        <fieldset disabled={published}>
          <legend className="font-extrabold">Ai đọc được</legend>
          <label className={radioRow}>
            <input type="radio" name="scope" className={radioClass} checked={!internal} onChange={() => onChange(scopePatch('PUBLIC', user))} />
            Mọi người, ở trang Tin tức
          </label>
          <label className={radioRow}>
            <input type="radio" name="scope" className={radioClass} checked={internal} onChange={() => onChange(scopePatch('INTERNAL', user))} />
            Chỉ thành viên, ở mục Thông báo
          </label>
          {published && <p className="text-[14.5px] text-muted">Bài này đã đăng nên không đổi được người đọc nữa.</p>}
          <FieldError messages={fields.scope} />
        </fieldset>

        {internal && !board && <p className="text-[15px]">Thông báo này gửi cho ban của bạn.</p>}
        {internal && board && (
          <>
            <label className={labelClass}>
              Gửi cho
              <select className={inputClass} value={values.audience ?? 'ALL'} onChange={(event) => onChange({ audience: event.target.value as PostAudience, audienceDepartmentId: null, audienceRoles: [] })}>
                {(Object.keys(AUDIENCE_LABEL) as PostAudience[]).map((option) => (
                  <option key={option} value={option}>
                    {AUDIENCE_LABEL[option]}
                  </option>
                ))}
              </select>
              <FieldError messages={fields.audience} />
            </label>
            {values.audience === 'DEPARTMENT' && (
              <label className={labelClass}>
                Ban nhận thông báo
                <select className={inputClass} value={values.audienceDepartmentId ?? ''} onChange={(event) => onChange({ audienceDepartmentId: event.target.value || null })}>
                  <option value="">Chọn ban</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {values.audience === 'ROLES' && (
              <fieldset>
                <legend className="font-extrabold">Nhóm nhận thông báo</legend>
                {AUDIENCE_ROLES.map((role) => (
                  <label key={role} className={radioRow}>
                    <input type="checkbox" className={radioClass} checked={values.audienceRoles.includes(role)} onChange={() => toggleRole(role)} />
                    {role === 'MEMBER' ? 'Mọi thành viên' : ROLE_LABEL[role]}
                  </label>
                ))}
              </fieldset>
            )}
            {missing && <FieldError messages={[missing.message]} />}
          </>
        )}

        {!internal && (
          <>
            <label className={labelClass}>
              Tên bài trên Google
              <input className={inputClass} maxLength={70} placeholder="Để trống thì lấy tiêu đề" value={values.metaTitle ?? ''} onChange={(event) => onChange({ metaTitle: event.target.value || null })} />
              <FieldError messages={fields.metaTitle} />
            </label>
            <label className={labelClass}>
              Mô tả trên Google
              <textarea className={`${inputClass} resize-none`} rows={3} maxLength={160} placeholder="Để trống thì lấy câu mở đầu" value={values.metaDescription ?? ''} onChange={(event) => onChange({ metaDescription: event.target.value || null })} />
              <FieldError messages={fields.metaDescription} />
            </label>
          </>
        )}
      </div>
    </details>
  )
}
