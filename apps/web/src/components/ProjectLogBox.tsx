import { type FormEvent, useState } from 'react'

import { useFormErrors } from '../hooks/useFormErrors'
import { useToast } from '../hooks/useToast'
import { api } from '../lib/api'
import { formatDayMonth } from '../lib/format'
import { Button } from './Button'
import { FieldError } from './FieldError'
import { inputClass } from './formClass'
import { Icon } from './Icon'
import { PersonAvatar } from './PersonAvatar'

export type ProjectLog = { id: string; body: string; createdAt: string; author: { fullName: string; avatarUrl: string | null } }

type LogBoxProps = { projectId: string; logs: readonly ProjectLog[]; canLog: boolean; onDone: () => void; variant?: 'primary' | 'blue' }

/** Nhật ký "Mỗi tuần một dòng" của dự án, dùng ở tab Nội bộ và trang của người làm. */
export function ProjectLogBox({ projectId, logs, canLog, onDone, variant = 'primary' }: LogBoxProps) {
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    setPending(true)
    errors.reset()
    try {
      await api(`/portal/projects/${projectId}/logs`, { body: { body: new FormData(form).get('body') } })
      form.reset()
      toast('Đã ghi vào nhật ký dự án')
      onDone()
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      {canLog && (
        <form {...errors.form} noValidate onSubmit={submit} className="mb-3">
          <div className="flex gap-2 max-sm:flex-col">
            <input name="body" aria-label="Tuần này nhóm làm được gì" placeholder="Tuần này nhóm làm được gì?" maxLength={500} autoComplete="off" className={`${inputClass} min-w-0 flex-1`} aria-invalid={!!errors.fields.body} />
            <Button type="submit" variant={variant} disabled={pending}>
              <Icon name="edit" className="text-[20px]" />
              {pending ? 'Đang ghi…' : 'Ghi lại'}
            </Button>
          </div>
          <FieldError messages={errors.fields.body} />
          {errors.message && !errors.fields.body && (
            <p role="alert" className="mt-1.5 font-bold text-apc-red-deep">
              {errors.message}
            </p>
          )}
        </form>
      )}
      {logs.length === 0 ? (
        <p className="border-t border-[#D5DDE8] py-3 text-muted">Nhật ký chưa có dòng nào.{canLog && ' Bạn ghi dòng đầu tiên nhé.'}</p>
      ) : (
        <ul>
          {logs.map((log) => (
            <li key={log.id} className="flex gap-[11px] border-t border-[#D5DDE8] py-2.5">
              <PersonAvatar name={log.author.fullName} src={log.author.avatarUrl} size={36} />
              <p className="min-w-0 flex-1 leading-[1.4] [overflow-wrap:anywhere]">
                <span className="block text-[14px] text-muted">
                  <b className="text-[15px] text-ink">{log.author.fullName}</b> · <time dateTime={log.createdAt}>{formatDayMonth(log.createdAt)}</time>
                </span>
                {log.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
