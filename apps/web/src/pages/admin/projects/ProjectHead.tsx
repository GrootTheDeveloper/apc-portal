import { type FormEvent, type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../components/ActionMenu'
import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { type ProjectStage, STAGES } from '../../../lib/project'
import { copyText } from '../../../lib/zalo'
import { type AdminProjectDetail, PROJECTS, type ProjectStatus } from './projects'

type HeadProps = {
  project: { id: string; slug: string; title: string; summary: string; stage: ProjectStage; status: ProjectStatus }
  memberCount: number
  /** dự án chưa lưu lần nào thì chưa có gì để thao tác */
  menu?: boolean
  /** thanh lưu và đưa lên web, chỉ có ở tab Hiện trên web */
  children?: ReactNode
  /** lưu nốt phần đang gõ trước khi đổi */
  before?: () => Promise<void>
  onChanged?: (project: AdminProjectDetail) => void
}

/** Đầu trang của một dự án, giống nhau ở cả hai tab: tên, tình trạng, câu giới thiệu và nút Thao tác. */
export function ProjectHead({ project, memberCount, menu = true, children, before, onChanged }: HeadProps) {
  const board = hasRole(useAuth().user, 'BOARD')
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState<'department' | 'archive' | null>(null)
  const stage = STAGES[project.stage]
  const archived = project.status === 'ARCHIVED'

  const items: ActionItem[] = [
    ...(project.status === 'PUBLISHED'
      ? [
          {
            label: 'Chép link dự án',
            icon: 'link',
            onClick: async () => toast((await copyText(`${window.location.origin}/projects/${project.slug}`)) ? 'Đã chép link dự án' : 'Trình duyệt chưa cho chép. Bạn mở dự án rồi chép link trên thanh địa chỉ giúp nhé.'),
          },
        ]
      : []),
    ...(archived ? [] : [{ label: 'Sửa thông tin vận hành', icon: 'dns', to: `${PROJECTS}/${project.id}/internal?edit=operations` }]),
    ...(board && !archived
      ? [
          { label: 'Đổi ban phụ trách', icon: 'groups', onClick: () => setOpen('department') },
          { label: 'Cất dự án', icon: 'inventory_2', danger: true, onClick: () => setOpen('archive') },
        ]
      : []),
  ]

  return (
    <header className="mb-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2.5">
        <h1 className="min-w-0 flex-1 basis-[240px] font-display text-[27px] font-extrabold leading-[44px] [overflow-wrap:anywhere] md:text-[31px]">
          {project.title}
          <span className={`ml-2.5 inline-block whitespace-nowrap rounded-[7px] px-2.5 py-[3px] align-middle font-body text-[14px] font-extrabold leading-[1.5] ${stage.solid}`}>{stage.label}</span>
        </h1>
        {children}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-[240px] text-[16px] text-muted">
          {[memberCount > 0 ? project.summary.replace(/\.$/, '') : project.summary, memberCount > 0 && `${memberCount} bạn cùng làm`].filter(Boolean).join(' · ')}
          {archived && ' Dự án đã được cất, bạn chỉ xem lại được.'}
        </p>
        {menu && items.length > 0 && <ActionMenu label="Thao tác" items={items} />}
      </div>

      {open === 'department' && (
        <DepartmentDialog
          id={project.id}
          onClose={() => setOpen(null)}
          before={before}
          onDone={(next) => {
            setOpen(null)
            toast(next.departmentName ? `${next.departmentName} phụ trách dự án này` : 'Đây là dự án của cả CLB')
            onChanged?.(next)
          }}
        />
      )}
      <ConfirmDialog
        open={open === 'archive'}
        danger
        title="Cất dự án này?"
        description={`“${project.title}” sẽ rời khỏi web và danh sách dự án, và bạn không đưa lên lại được. Nếu chỉ muốn tạm ẩn, bạn tắt “Hiện trên web” nhé.`}
        confirmLabel="Cất dự án"
        cancelLabel="Giữ lại"
        reason="none"
        onConfirm={async () => {
          await before?.()
          const { updatedAt } = await api<AdminProjectDetail>(`${PROJECTS}/${project.id}`)
          await api(`${PROJECTS}/${project.id}/status`, { method: 'PATCH', body: { action: 'archive', updatedAt } })
          toast('Đã cất dự án')
          navigate(PROJECTS)
        }}
        onClose={() => setOpen(null)}
        onReload={() => window.location.reload()}
      />
    </header>
  )
}

type DepartmentDialogProps = { id: string; onClose: () => void; before: (() => Promise<void>) | undefined; onDone: (project: AdminProjectDetail) => void }

function DepartmentDialog({ id, onClose, before, onDone }: DepartmentDialogProps) {
  const project = useApi<AdminProjectDetail>(`${PROJECTS}/${id}`)
  const about = useApi<{ departments: { id: string; name: string }[] }>('/public/about')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const current = project.data
  const departments = about.data?.departments ?? []

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const departmentId = String(new FormData(event.currentTarget).get('departmentId')) || null
    setPending(true)
    errors.reset()
    try {
      await before?.()
      const { updatedAt } = await api<AdminProjectDetail>(`${PROJECTS}/${id}`)
      onDone(await api<AdminProjectDetail>(`${PROJECTS}/${id}`, { method: 'PATCH', body: { departmentId, updatedAt } }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Đổi ban phụ trách" onClose={onClose}>
      <AsyncState loading={project.loading || about.loading} error={project.error ?? about.error} empty={false} onRetry={() => (project.reload(), about.reload())}>
        <form {...errors.form} noValidate onSubmit={submit}>
          <div className="grid gap-4 pb-3">
            {errors.message && (
              <p role="alert" className="admin-note admin-note-red">
                {errors.message}
              </p>
            )}
            <label className={labelClass}>
              Ban phụ trách
              <select name="departmentId" className={inputClass} defaultValue={current?.departmentId ?? ''} aria-invalid={!!errors.fields.departmentId}>
                <option value="">Cả CLB</option>
                {current?.departmentId && !departments.some((department) => department.id === current.departmentId) && <option value={current.departmentId}>{current.departmentName}</option>}
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
              <span className="text-[14.5px] font-normal text-muted">Trưởng ban phụ trách sửa được phần Nội bộ của dự án.</span>
              <FieldError messages={errors.fields.departmentId} />
            </label>
          </div>
          <div className="admin-actions">
            <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
            <Button type="submit" disabled={pending}>
              {pending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </div>
        </form>
      </AsyncState>
    </AdminModal>
  )
}
