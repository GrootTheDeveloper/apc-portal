import { type FormEvent, useRef, useState } from 'react'

import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { TokenTextarea } from './TokenTextarea'
import type { Draft, MessageItem } from './types'

type EditorProps = {
  item: MessageItem
  draft: Draft
  dirty: boolean
  onChange: (draft: Draft) => void
  onSaved: (saved: Pick<MessageItem, 'subject' | 'body' | 'updatedAt'>) => void
  /** bỏ phần đang sửa; `reload` khi lời trên máy chủ đã đổi */
  onDiscard: (reload?: boolean) => void
}

export function MessageEditor({ item, draft, dirty, onChange, onSaved, onDiscard }: EditorProps) {
  const errors = useFormErrors()
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [resetting, setResetting] = useState(false)
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  // Ô vừa đứng con trỏ: mục tự điền được chèn vào đó.
  const lastField = useRef<'subject' | 'body'>('body')
  const email = item.channel === 'EMAIL'

  function set(field: 'subject' | 'body', value: string) {
    errors.edited(field)
    onChange({ ...draft, [field]: value })
  }

  function insert(name: string) {
    const field = lastField.current
    const element = field === 'subject' ? subjectRef.current : bodyRef.current
    if (!element) return
    const token = `{${name}}`
    const start = element.selectionStart ?? element.value.length
    const end = element.selectionEnd ?? start
    set(field, element.value.slice(0, start) + token + element.value.slice(end))
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(start + token.length, start + token.length)
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!dirty) return toast('Bạn chưa đổi gì nên tụi mình giữ nguyên.')
    setPending(true)
    try {
      const saved = await api<Pick<MessageItem, 'subject' | 'body' | 'updatedAt'>>(`/admin/message-templates/${item.key}`, { method: 'PUT', body: draft })
      errors.reset()
      toast('Đã lưu lời mới.')
      onSaved(saved)
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(false)
    }
  }

  function restore() {
    if (!item.isDefault) return setResetting(true)
    onDiscard()
    toast(dirty ? 'Đã đưa về mẫu gốc.' : 'Mẫu này đang là mẫu gốc rồi.')
  }

  async function reset() {
    await api(`/admin/message-templates/${item.key}`, { method: 'DELETE', body: { updatedAt: item.updatedAt } })
    toast('Đã đưa về mẫu gốc.')
    onDiscard(true)
  }

  return (
    <section className="admin-panel min-w-0 self-start !rounded-[14px] p-4">
      <form {...errors.form} noValidate onSubmit={save} className="grid gap-4">
        <div className="flex items-center justify-end gap-2 max-sm:flex-wrap">
          <h2 className="mr-auto min-w-0 text-balance font-display text-[24px] font-bold leading-tight">{item.label}</h2>
          <Button type="button" variant="text" disabled={pending} onClick={restore}>
            <Icon name="restart_alt" className="text-[20px]" />
            Đưa về mẫu gốc
          </Button>
          <Button type="submit" disabled={pending}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>

        {errors.message && (
          <div role="alert" className="admin-note admin-note-red">
            {errors.message}
            {errors.stale && (
              <Button type="button" variant="outline" className="ml-2" onClick={() => onDiscard(true)}>
                Tải lại
              </Button>
            )}
          </div>
        )}

        {email && (
          <label className={labelClass}>
            Tiêu đề email
            <span className="font-body text-[14px] font-normal text-muted">Mọi tiêu đề đều bắt đầu bằng [APC]</span>
            <input
              ref={subjectRef}
              name="subject"
              className={inputClass}
              value={draft.subject}
              readOnly={pending}
              maxLength={200}
              aria-invalid={!!errors.fields.subject}
              onFocus={() => (lastField.current = 'subject')}
              onChange={(event) => set('subject', event.target.value)}
            />
            <FieldError messages={errors.fields.subject} />
          </label>
        )}

        <label className={labelClass}>
          Nội dung
          <TokenTextarea
            ref={bodyRef}
            name="body"
            value={draft.body}
            readOnly={pending}
            maxLength={4000}
            aria-invalid={!!errors.fields.body}
            onFocus={() => (lastField.current = 'body')}
            onChange={(event) => set('body', event.target.value)}
          />
          <FieldError messages={errors.fields.body} />
        </label>

        <div>
          <p className="mb-2 font-extrabold">Chèn mục tự điền</p>
          <div className="flex flex-wrap gap-2">
            {Object.keys(item.samples).map((name) => (
              <button key={name} type="button" className="token-chip" disabled={pending} onClick={() => insert(name)}>
                <Icon name="add" className="text-[18px]" />
                {name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[14px] text-muted">
            {email ? 'Khi gửi, web sẽ tự điền thông tin của từng bạn vào các mục này.' : 'Khi nhắn, web sẽ tự điền thông tin của từng bạn vào các mục này.'}
          </p>
        </div>
      </form>

      <ConfirmDialog
        open={resetting}
        title="Đưa về mẫu gốc?"
        description={`Lời bạn đã sửa ở mẫu "${item.label}" sẽ được bỏ, thư sau này dùng lại lời gốc.`}
        confirmLabel="Đưa về mẫu gốc"
        reason="none"
        onConfirm={reset}
        onClose={() => setResetting(false)}
        onReload={() => onDiscard(true)}
      />
    </section>
  )
}
