import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { discardUnsaved, useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import type { AboutData } from '../../about/types'
import type { MailboxStatus } from '../email-deliveries/types'
import { TokenTextarea } from '../message-templates/TokenTextarea'
import { audienceName, toAudience, toForm } from './audienceForm'
import { AudiencePicker } from './AudiencePicker'
import { MailPreview } from './MailPreview'
import type { AudienceOptions, Mailing } from './types'

const MAX_RECIPIENTS = 500
type Saved = { id: string; updatedAt: string }
type ComposerProps = {
  /** null là thư mới */
  mailing: Mailing | null
  /** vừa lưu lần đầu */
  onCreated: (id: string) => void
  onReload: () => void
}

export function MailingComposer({ mailing, onCreated, onReload }: ComposerProps) {
  const navigate = useNavigate()
  const toast = useToast()
  const errors = useFormErrors()
  const [draft, setDraft] = useState(() => ({ subject: mailing?.subject ?? '', body: mailing?.body ?? '', audience: toForm(mailing?.audience ?? null) }))
  // Bản đã nằm trên máy chủ, để biết còn chữ chưa lưu không.
  const [stored, setStored] = useState(draft)
  const [saved, setSaved] = useState<Saved | null>(mailing)
  const [pending, setPending] = useState<'save' | 'test' | null>(null)
  const [asking, setAsking] = useState<'send' | 'drop' | null>(null)
  const [changed, setChanged] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const lastField = useRef<'subject' | 'body'>('body')

  const dirty = JSON.stringify(draft) !== JSON.stringify(stored)
  useUnsaved(dirty && !pending)
  // Đứng sau useUnsaved: lúc đổi địa chỉ thì phần chưa lưu đã được tính là xong.
  const createdId = mailing ? null : saved?.id
  useEffect(() => {
    if (createdId) navigate(`/admin/mailings/${createdId}`, { replace: true })
  }, [createdId, navigate])

  const options = useApi<AudienceOptions>('/admin/mailings/options')
  const audience = toAudience(draft.audience, options.data)
  const audienceKey = JSON.stringify(audience)
  const request = useMemo(() => ({ method: 'POST' as const, body: { audience: JSON.parse(audienceKey) as unknown } }), [audienceKey])
  const people = useApi<{ count: number; items: { name: string; email: string }[] }>(audience && '/admin/mailings/audience', request)
  const count = people.data?.count

  const mailbox = useApi<MailboxStatus>('/admin/email/status').data
  const about = useApi<AboutData>('/public/about').data
  const connected = mailbox?.configured !== false && about?.canSendEmail !== false

  function set(patch: Partial<typeof draft>) {
    errors.edited(...Object.keys(patch))
    setChanged('')
    setDraft((current) => ({ ...current, ...patch }))
  }

  function insertName() {
    const field = lastField.current
    const element = field === 'subject' ? subjectRef.current : bodyRef.current
    if (!element) return
    const start = element.selectionStart ?? element.value.length
    const end = element.selectionEnd ?? start
    set({ [field]: `${element.value.slice(0, start)}{Tên}${element.value.slice(end)}` })
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(start + 5, start + 5)
    })
  }

  /** Lưu nếu còn thay đổi. Trả về bản đang nằm trên máy chủ, hoặc null khi chưa lưu được. */
  async function save(): Promise<Saved | null> {
    if (saved && !dirty) return saved
    if (!audience) {
      errors.reject({ audience: ['Bạn chọn gửi cho ai trước đã nhé.'] })
      return null
    }
    setPending('save')
    try {
      const body = { subject: draft.subject, body: draft.body, audience }
      const next = saved
        ? await api<Saved>(`/admin/mailings/${saved.id}`, { method: 'PATCH', body: { ...body, updatedAt: saved.updatedAt } })
        : await api<Saved>('/admin/mailings', { body })
      errors.reset()
      setStored(draft)
      setSaved(next)
      if (!saved) onCreated(next.id)
      return next
    } catch (caught) {
      errors.fail(caught)
      return null
    } finally {
      setPending(null)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saved && !dirty) return toast('Bản nháp đã được lưu rồi.')
    if (await save()) toast('Đã lưu nháp.')
  }

  async function ask() {
    setChanged('')
    if (await save()) setAsking('send')
  }

  async function send() {
    if (!saved || !count) return
    try {
      await api(`/admin/mailings/${saved.id}/send`, { body: { updatedAt: saved.updatedAt, expected: count } })
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.data?.reason === 'audience_changed')) throw caught
      // Không tự gửi: cho xem lại danh sách mới rồi bấm lại.
      setChanged(caught.message)
      setListOpen(true)
      people.reload()
      return
    }
    toast('Tụi mình đang gửi thư đi.')
    onReload()
  }

  async function test() {
    if (!saved) return
    setPending('test')
    try {
      await api(`/admin/mailings/${saved.id}/test`, { method: 'POST' })
      toast('Tụi mình đang gửi thư thử tới email của bạn.')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa gửi thử được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(null)
    }
  }

  async function drop() {
    await api(`/admin/mailings/${saved?.id}`, { method: 'DELETE' })
    discardUnsaved()
    toast('Đã bỏ bản nháp.')
    navigate('/admin/mailings')
  }

  const testBlocked = !connected ? 'Máy chủ chưa kết nối hộp thư nên chưa gửi được.' : !saved || dirty ? 'Bạn lưu nháp rồi gửi thử nhé.' : ''
  const tooMany = (count ?? 0) > MAX_RECIPIENTS

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="admin-panel min-w-0 !rounded-[14px]">
        <form {...errors.form} noValidate onSubmit={submit}>
          <div className="grid gap-5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[24px] font-bold leading-tight">{saved ? 'Bản nháp' : 'Thư mới'}</h2>
              {saved && (
                <Button type="button" variant="text" disabled={!!pending} onClick={() => setAsking('drop')}>
                  <Icon name="delete" className="text-[20px]" />
                  Bỏ nháp
                </Button>
              )}
            </div>

            {errors.message && (
              <div role="alert" className="admin-note admin-note-red !mb-0">
                {errors.message}
                {errors.stale && (
                  <Button type="button" variant="outline" className="ml-2" onClick={onReload}>
                    Tải lại
                  </Button>
                )}
              </div>
            )}

            <div className="grid gap-3">
              <p className="font-extrabold">Gửi cho ai</p>
              <AsyncState compact loading={options.loading} error={options.error} empty={false} onRetry={options.reload}>
                {options.data && <AudiencePicker form={draft.audience} options={options.data} disabled={!!pending} onChange={(next) => set({ audience: next })} />}
              </AsyncState>
              <FieldError messages={errors.fields.audience} />
              {changed && <p role="alert" className="admin-note admin-note-gold !mb-0">{changed}</p>}
              {!audience ? (
                <p className="text-muted">{draft.audience.kind === 'DEPARTMENTS' ? 'Bạn chọn ít nhất một ban để xem ai sẽ nhận.' : 'Chưa có ai trong nhóm này.'}</p>
              ) : (
                <AsyncState compact loading={people.loading} error={people.error} empty={false} onRetry={people.reload}>
                  {people.data && (
                    <details open={listOpen} onToggle={(event) => setListOpen(event.currentTarget.open)} className="rounded-[10px] border border-[#d5dde8]">
                      <summary className="cursor-pointer px-3 py-3 font-extrabold text-apc-blue">{people.data.count} người sẽ nhận</summary>
                      <ul className="max-h-64 overflow-auto border-t border-[#d5dde8] px-3 py-1">
                        {people.data.items.map((person) => (
                          <li key={person.email} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                            <b>{person.name}</b>
                            <span className="break-all text-muted">{person.email}</span>
                          </li>
                        ))}
                        {people.data.count === 0 && <li className="py-1.5 text-muted">Nhóm này hiện chưa có ai.</li>}
                      </ul>
                    </details>
                  )}
                </AsyncState>
              )}
              {tooMany && <p className="font-bold text-apc-red-deep">Mỗi lần gửi tối đa {MAX_RECIPIENTS} người, bạn chia nhỏ nhóm ra giúp nhé.</p>}
            </div>

            <label className={labelClass}>
              Tiêu đề
              <span className="font-body text-[14px] font-normal text-muted">Mọi tiêu đề đều bắt đầu bằng [APC]</span>
              <input
                ref={subjectRef}
                name="subject"
                className={inputClass}
                value={draft.subject}
                readOnly={!!pending}
                maxLength={150}
                aria-invalid={!!errors.fields.subject}
                onFocus={() => (lastField.current = 'subject')}
                onChange={(event) => set({ subject: event.target.value })}
              />
              <FieldError messages={errors.fields.subject} />
            </label>

            <div className="grid gap-2">
              <label className={labelClass}>
                Nội dung
                <TokenTextarea
                  ref={bodyRef}
                  name="body"
                  value={draft.body}
                  readOnly={!!pending}
                  maxLength={10000}
                  aria-invalid={!!errors.fields.body}
                  onFocus={() => (lastField.current = 'body')}
                  onChange={(event) => set({ body: event.target.value })}
                />
                <FieldError messages={errors.fields.body} />
              </label>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <button type="button" className="token-chip" disabled={!!pending} onClick={insertName}>
                  <Icon name="add" className="text-[18px]" />
                  Tên
                </button>
                <p className="text-[14px] text-muted">Mục này được điền tên từng bạn. Đường link gõ trong nội dung sẽ tự bấm được.</p>
              </div>
            </div>
          </div>

          <div className="admin-actions">
            <Button type="submit" variant="outline" disabled={!!pending}>
              <Icon name="save" className="text-[20px]" />
              {pending === 'save' ? 'Đang lưu…' : 'Lưu nháp'}
            </Button>
            <Button type="button" disabled={!!pending || !connected || !count || tooMany} onClick={ask}>
              <Icon name="send" className="text-[20px]" />
              Gửi thư
            </Button>
          </div>
        </form>
      </section>

      <section aria-label="Xem trước" className="grid min-w-0 content-start gap-3">
        <h2 className="font-extrabold">Người nhận sẽ thấy</h2>
        <MailPreview subject={draft.subject} body={draft.body} audience={audience} options={options.data} />
        <Button type="button" variant="outline" className="w-full" disabled={!!pending || !!testBlocked} onClick={test}>
          <Icon name="outgoing_mail" className="text-[20px]" />
          {pending === 'test' ? 'Đang gửi…' : 'Gửi thử cho mình'}
        </Button>
        {testBlocked && <p className="text-[14px] text-muted">{testBlocked}</p>}
      </section>

      <ConfirmDialog
        open={asking === 'send'}
        title="Gửi thư này?"
        description={audience ? `Thư sẽ gửi cho ${audienceName(audience, options.data)}, gồm ${count ?? 0} người. Gửi rồi thì không thu lại được.` : ''}
        confirmLabel="Gửi thư"
        confirmIcon="send"
        reason="none"
        onConfirm={send}
        onClose={() => setAsking(null)}
        onReload={onReload}
      />
      <ConfirmDialog
        open={asking === 'drop'}
        title="Bỏ bản nháp này?"
        description="Bản nháp sẽ không còn trong danh sách nữa."
        confirmLabel="Bỏ nháp"
        danger
        reason="none"
        onConfirm={drop}
        onClose={() => setAsking(null)}
        onReload={onReload}
      />
    </div>
  )
}
