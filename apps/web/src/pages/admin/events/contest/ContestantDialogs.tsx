import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { Switch } from '../../../../components/Switch'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useSite } from '../../../../hooks/useSite'
import { api, ApiError } from '../../../../lib/api'
import { formatDayMonth } from '../../../../lib/format'
import { zaloLink } from '../../../../lib/zalo'
import { givenName } from '../../recruitment/board'
import type { AdminEvent } from '../types'
import { cohortOrSchool, type Contestant } from './types'

/** Tin chép sẵn: có tài khoản thì gửi kèm, chưa có thì hỏi bạn ấy. */
function accountMessage(person: Contestant, account: string | null, event: Pick<AdminEvent, 'title' | 'qualifierStartAt' | 'startAt'>, umtojUrl: string) {
  const hello = `Chào ${givenName(person.fullName)}, tụi mình là APC đây.`
  if (!account) return `${hello} Bạn đã đăng ký ${event.title} nhưng tụi mình chưa có tài khoản UMTOJ của bạn. Nếu có rồi, bạn nhắn tên tài khoản cho tụi mình nhé. Nếu chưa có, tụi mình sẽ cấp cho bạn.`
  return `${hello} Tài khoản UMTOJ của bạn để thi ${event.title} là ${account}. Bạn đăng nhập thử${umtojUrl && ` tại ${umtojUrl}`} trước ngày ${formatDayMonth(event.qualifierStartAt ?? event.startAt)} nhé.`
}

/** Nhắn Zalo, không có số thì gửi email. `narrow`: điện thoại chỉ còn icon. */
export function ContactButton({ person, event, account = person.judgeAccount, narrow = false }: { person: Contestant; event: AdminEvent; account?: string | null; narrow?: boolean }) {
  const text = accountMessage(person, account, event, useSite().site.settings.umtojUrl)
  if (zaloLink(person.phone)) {
    if (!narrow) return <ZaloButton phone={person.phone} text={text} />
    return (
      <>
        <span className="max-md:hidden">
          <ZaloButton phone={person.phone} text={text} />
        </span>
        <span className="md:hidden">
          <ZaloButton phone={person.phone} text={text} compactName={person.fullName} />
        </span>
      </>
    )
  }
  if (!person.email) return null
  return (
    <a href={`mailto:${person.email}?subject=${encodeURIComponent(event.title)}&body=${encodeURIComponent(text)}`} className={buttonClass('outline')}>
      <Icon name="mail" className="text-[20px]" />
      <span className={narrow ? 'max-md:sr-only' : ''}>Gửi email</span>
      <span className="sr-only"> cho {person.fullName}</span>
    </a>
  )
}

/** Điền tài khoản cho cả loạt bạn đang thiếu, hoặc sửa của một bạn. */
export function AccountsDialog({ event, people, onClose, onSaved }: { event: AdminEvent; people: Contestant[]; onClose: () => void; onSaved: (count: number) => void }) {
  const errors = useFormErrors()
  // Giữ danh sách lúc mở, để danh sách phía sau tải lại không làm mất dòng đang điền.
  const [rows] = useState(people)
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(people.map(({ id, judgeAccount }) => [id, judgeAccount ?? ''])))
  const [pending, setPending] = useState(false)
  const changed = rows.filter(({ id, judgeAccount }) => values[id]!.trim() !== (judgeAccount ?? ''))
  const missing = rows.filter(({ judgeAccount }) => !judgeAccount).length

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending || changed.length === 0) return
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/events/${event.id}/judge-accounts`, { method: 'PUT', body: { items: changed.map(({ id }) => ({ registrationId: id, judgeAccount: values[id]!.trim() || null })) } })
      onSaved(changed.length)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal narrow title="Điền tài khoản UMTOJ" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="px-1 pb-4 sm:px-2">
          <p className="pb-2.5 text-muted">
            {missing > 0 ? `Hiện có ${missing} bạn chưa có tài khoản. Sau khi điền xong, bạn bấm Nhắn Zalo, tin nhắn chép sẵn đã có kèm tài khoản.` : 'Sau khi đổi, bạn bấm Nhắn Zalo để báo cho bạn ấy, tin nhắn chép sẵn đã có kèm tài khoản.'}
          </p>
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          <ul>
            {rows.map((person) => {
              // Lỗi API đánh số theo danh sách gửi đi, chỉ gồm các dòng vừa đổi.
              const path = `items.${changed.indexOf(person)}.judgeAccount`
              const problem = errors.paths[path]
              return (
                <li key={person.id} className="grid grid-cols-[38px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.5 border-t border-[#D5DDE8] py-[15px] sm:grid-cols-[38px_minmax(0,1fr)_190px_auto]">
                  <PersonAvatar name={person.fullName} src={person.avatarUrl} size={38} />
                  <p className="min-w-0 leading-[1.4] [overflow-wrap:anywhere]">
                    <b className="block">{person.fullName}</b>
                    <span className="text-[14.5px] text-muted">{cohortOrSchool(person)}</span>
                  </p>
                  <div className="col-span-2 flex items-start gap-2.5 sm:contents">
                    <div className="min-w-0 flex-1">
                      <input
                        name={path}
                        aria-label={`Tài khoản UMTOJ của ${person.fullName}`}
                        placeholder="Tên"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={40}
                        className={inputClass}
                        aria-invalid={!!problem}
                        value={values[person.id]}
                        onChange={(change) => setValues({ ...values, [person.id]: change.target.value })}
                      />
                      <FieldError messages={problem} />
                    </div>
                    <ContactButton person={person} event={event} account={values[person.id]!.trim().toLowerCase() || null} />
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || changed.length === 0}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

type ContestantDialogProps = { event: AdminEvent; person: Contestant; editable: boolean; onClose: () => void; onChanged: () => void; onAccount: () => void }

/** Thông tin một thí sinh, mở khi bấm vào tên. */
export function ContestantDialog({ event, person, editable, onClose, onChanged, onAccount }: ContestantDialogProps) {
  const [notForPrize, setNotForPrize] = useState(person.notForPrize)
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const about = [person.studentId && `MSSV ${person.studentId}`, person.cohort, person.faculty && `khoa ${person.faculty}`, person.school].filter(Boolean).join(', ')
  const contact = [person.email, person.phone && `Zalo ${person.phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')}`].filter(Boolean).join(', ')

  async function toggle(next: boolean) {
    setPending(true)
    setProblem('')
    setNotForPrize(next)
    try {
      await api(`/admin/events/${event.id}/contestants/${person.id}`, { method: 'PATCH', body: { notForPrize: next } })
      onChanged()
    } catch (caught) {
      setNotForPrize(!next)
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa đổi được, bạn thử lại nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AdminModal narrow title={person.fullName} onClose={onClose}>
      <ModalTitle {...(about ? { note: about } : {})}>{person.fullName}</ModalTitle>
      <div className="px-1 pb-5 sm:px-2">
        {contact && <p className="mb-3 text-muted [overflow-wrap:anywhere]">{contact}</p>}
        <dl className="grid grid-cols-1 gap-2 border-b border-[#D5DDE8] pb-3 sm:grid-cols-[4fr_5fr]">
          <div className={`rounded-xl px-3 py-[7px] ${person.judgeAccount ? 'bg-soft' : 'bg-apc-red-pale text-apc-red-deep'}`}>
            <dt className={`text-[14px] font-bold ${person.judgeAccount ? 'text-muted' : ''}`}>Tài khoản UMTOJ</dt>
            <dd className={`font-extrabold [overflow-wrap:anywhere] ${person.judgeAccount ? 'font-code' : ''}`}>{person.judgeAccount ?? 'Chưa có'}</dd>
          </div>
          <div className="rounded-xl bg-soft px-3 py-[7px]">
            <dt className="text-[14px] font-bold text-muted">Cho phép đăng ảnh</dt>
            <dd className="flex items-center gap-1.5 font-extrabold">
              <Icon name={person.allowsPhoto ? 'photo_camera' : 'no_photography'} className={`text-[20px] ${person.allowsPhoto ? 'text-apc-blue' : 'text-muted'}`} />
              {person.allowsPhoto ? 'Đồng ý' : 'Chưa đồng ý'}
            </dd>
          </div>
        </dl>
        <div className="mt-2.5">
          <Switch label="Khách, không xét giải" checked={notForPrize} disabled={pending || !editable} onChange={(next) => void toggle(next)} />
          <p className="mt-1 text-[14.5px] text-muted">Bật mục này nếu bạn ấy là khách từ trường khác được mời. Bạn ấy vẫn thi và có điểm, nhưng không tính vào giải.</p>
          {problem && (
            <p role="alert" className="admin-note admin-note-red !mb-0 mt-3">
              {problem}
            </p>
          )}
        </div>
      </div>
      <div className="admin-actions">
        <ContactButton person={person} event={event} />
        {editable && (
          <Button type="button" disabled={pending} onClick={onAccount}>
            <Icon name="key" className="text-[20px]" />
            {person.judgeAccount ? 'Đổi tài khoản' : 'Điền tài khoản'}
          </Button>
        )}
      </div>
    </AdminModal>
  )
}
