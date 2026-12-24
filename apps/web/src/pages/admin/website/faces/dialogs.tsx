import { type FormEvent, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { FacePhoto } from '../../../../components/FacePhoto'
import { FieldError } from '../../../../components/FieldError'
import { FileUpload } from '../../../../components/FileUpload'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { SearchField } from '../../../../components/SearchField'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { AVATAR_CROP } from '../../../../lib/avatarCrop'
import { formatDate, toVnDatetimeInput } from '../../../../lib/format'
import { departmentLabel } from '../../../portal/feed/text'
import { type AdminAlumnus, type AdminFace, type AdminFaces, FACES_API } from './types'

type DialogProps = { onClose: () => void; onSaved: () => void }

const Optional = () => <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>

function FormActions({ pending, disabled = false, children }: { pending: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <div className="admin-actions">
      <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
      <Button type="submit" disabled={pending || disabled}>
        {children}
      </Button>
    </div>
  )
}

/** Sửa vai hiện trên thẻ của một thành viên. Để trống thì về tên ban. */
export function LabelDialog({ face, onClose, onSaved }: DialogProps & { face: AdminFace }) {
  const [label, setLabel] = useState(face.label ?? '')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    try {
      await api(`${FACES_API}/members/${face.id}`, { method: 'PATCH', body: { label } })
      onSaved()
      onClose()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title={`Vai của ${face.fullName}`} onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-3.5 pb-3.5">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          <label className={labelClass}>
            Vai hiện trên thẻ
            <input name="label" maxLength={60} autoComplete="off" placeholder={face.department ? departmentLabel(face.department) : 'Ví dụ: Tiểu ban Nội dung'} aria-invalid={!!errors.fields.label} value={label} onChange={(event) => setLabel(event.target.value)} className={inputClass} />
            <FieldError messages={errors.fields.label} />
          </label>
          <p className="text-[15px] text-muted">Nếu bạn để trống, thẻ sẽ ghi tên ban. Vai này chỉ để hiện trên web, không kèm thêm quyền nào.</p>
        </div>
        <FormActions pending={pending}>{pending ? 'Đang lưu' : 'Lưu'}</FormActions>
      </form>
    </AdminModal>
  )
}

const today = () => toVnDatetimeInput(new Date()).slice(0, 10)

/** Sửa thẻ một cựu thành viên và ghi lại câu trả lời đồng ý. Có tài khoản thì bạn ấy tự trả lời, tự đổi ảnh. */
export function AlumnusDialog({ person, seed, members, onClose, onSaved }: DialogProps & { person: AdminAlumnus; seed: number; members: AdminFaces['members'] }) {
  const { user } = useAuth()
  const [currentJob, setCurrentJob] = useState(person.currentJob ?? '')
  const [link, setLink] = useState(person.link ?? '')
  const [photoFileId, setPhotoFileId] = useState<string>()
  const [preview, setPreview] = useState(person.avatarUrl)
  const [byZalo, setByZalo] = useState(false)
  const [askedOn, setAskedOn] = useState(today)
  const [askedById, setAskedById] = useState(user?.id ?? '')
  const [pending, setPending] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()
  const hasAccount = person.userId !== null
  const shown = person.status === 'SHOWN'
  const invalid = (name: string) => errors.paths[`zaloConsent.${name}`]

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    try {
      await api(`${FACES_API}/alumni/${person.id}`, {
        method: 'PATCH',
        body: {
          updatedAt: person.updatedAt,
          ...(currentJob !== (person.currentJob ?? '') ? { currentJob } : {}),
          ...(link !== (person.link ?? '') ? { link } : {}),
          ...(photoFileId ? { photoFileId } : {}),
          ...(byZalo ? { zaloConsent: { askedOn, askedById } } : {}),
        },
      })
      onSaved()
      onClose()
      toast(byZalo ? `${person.fullName} đã hiện trên web` : 'Đã lưu thẻ')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <>
      <AdminModal small title={`Sửa thẻ ${person.fullName}`} onClose={onClose}>
        <form {...errors.form} onSubmit={submit} noValidate>
          <div className="grid gap-4 pb-4">
            {errors.message && (
              <p role="alert" className="admin-note admin-note-red">
                {errors.message}
              </p>
            )}
            <div>
              <div className="flex items-center gap-3.5">
                <span className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[14px] bg-soft">
                  <FacePhoto key={preview} src={preview} sizes="72px" seed={seed} />
                </span>
                {hasAccount ? (
                  <p className="text-muted">Bạn ấy có tài khoản nên tự đổi ảnh ở mục Hồ sơ.</p>
                ) : (
                  <FileUpload
                    purpose="AVATAR"
                    compact
                    label="Tải ảnh"
                    crop={AVATAR_CROP}
                    current={preview}
                    disabled={pending}
                    onUploaded={(id) => {
                      setPhotoFileId(id)
                      setPreview(`/api/portal/files/${id}`)
                      errors.edited('photoFileId')
                    }}
                  />
                )}
              </div>
              <FieldError messages={errors.fields.photoFileId} />
            </div>
            <label className={labelClass}>
              <span>
                Việc hiện tại <Optional />
              </span>
              <input name="currentJob" maxLength={120} autoComplete="off" placeholder="Bạn ấy cho biết thì ghi" aria-invalid={!!errors.fields.currentJob} value={currentJob} onChange={(event) => setCurrentJob(event.target.value)} className={inputClass} />
              <FieldError messages={errors.fields.currentJob} />
            </label>
            <label className={labelClass}>
              <span>
                Link của bạn ấy <Optional />
              </span>
              <input name="link" inputMode="url" maxLength={300} autoComplete="off" placeholder="linkedin.com/in/…" aria-invalid={!!errors.fields.link} value={link} onChange={(event) => setLink(event.target.value)} className={inputClass} />
              <FieldError messages={errors.fields.link} />
            </label>

            <fieldset className="grid gap-2">
              <legend className="mb-2 font-extrabold">Bạn ấy đồng ý bằng cách nào?</legend>
              {hasAccount ? (
                <Choice checked disabled title="Tự bấm trên Portal" note={shown ? 'Bạn ấy đã đồng ý và đang hiện trên web' : person.status === 'DECLINED' ? 'Bạn ấy đã chọn không hiện' : 'Bạn ấy còn tài khoản, tụi mình đã gửi lời mời ở chuông'} />
              ) : shown ? (
                <div className="flex flex-wrap items-center gap-x-4 rounded-xl bg-apc-blue-pale px-3.5 py-2.5">
                  <p className="min-w-0 flex-1">
                    <b className="block">Đã trả lời qua Zalo</b>
                    {person.asked && `Hỏi ngày ${formatDate(person.asked.at)}${person.asked.by ? `, ${person.asked.by} hỏi` : ''}`}
                  </p>
                  <Button type="button" variant="text" onClick={() => setWithdrawing(true)}>
                    Gỡ khỏi web
                  </Button>
                </div>
              ) : (
                <>
                  <Choice disabled title="Tự bấm trên Portal" note="Dành cho bạn còn tài khoản" />
                  <Choice checked={byZalo} onChange={() => setByZalo(true)} title="Trả lời qua Zalo" note="Ghi ngày và người hỏi" />
                  {byZalo && (
                    <div className="grid gap-3 rounded-xl p-3.5 shadow-[inset_0_0_0_1.5px_#D5DDE8] sm:grid-cols-2">
                      <label className={labelClass}>
                        Ngày hỏi
                        <input type="date" name="askedOn" max={today()} aria-invalid={!!invalid('askedOn')} value={askedOn} onChange={(event) => setAskedOn(event.target.value)} className={inputClass} />
                        <FieldError messages={invalid('askedOn')} />
                      </label>
                      <label className={labelClass}>
                        Người hỏi
                        <select name="askedById" aria-invalid={!!invalid('askedById')} value={askedById} onChange={(event) => setAskedById(event.target.value)} className={inputClass}>
                          {members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.fullName}
                            </option>
                          ))}
                        </select>
                        <FieldError messages={invalid('askedById')} />
                      </label>
                      <p className="text-[15px] text-muted sm:col-span-2">Khi bạn bấm Lưu, bạn ấy sẽ hiện trên web với tên, ảnh, khóa, ngành, câu nói và việc đang làm.</p>
                    </div>
                  )}
                  {person.status === 'DECLINED' ? (
                    <p className="text-[15px] text-muted">Lần trước bạn ấy đã trả lời là không. Bạn chỉ ghi lại khi bạn ấy đổi ý nhé.</p>
                  ) : (
                    <Button type="button" variant="text" className="justify-self-start" onClick={() => setWithdrawing(true)}>
                      Bạn ấy không muốn hiện
                    </Button>
                  )}
                </>
              )}
            </fieldset>
          </div>
          <FormActions pending={pending}>{pending ? 'Đang lưu' : 'Lưu'}</FormActions>
        </form>
      </AdminModal>
      <ConfirmDialog
        open={withdrawing}
        danger={shown}
        title={shown ? `Gỡ ${person.fullName} khỏi web?` : `${person.fullName} không muốn hiện?`}
        description={shown ? 'Tên và ảnh của bạn ấy sẽ rời khỏi web ngay. Nếu sau này muốn hiện lại, bạn hỏi lại bạn ấy trước nhé.' : 'Tụi mình sẽ ghi lại câu trả lời này và không hỏi bạn ấy nữa.'}
        confirmLabel={shown ? 'Gỡ khỏi web' : 'Ghi lại'}
        reason="none"
        onConfirm={async () => {
          await api(`${FACES_API}/alumni/${person.id}/withdraw`, { method: 'POST' })
          onSaved()
          onClose()
          toast(shown ? 'Đã gỡ khỏi web' : 'Đã ghi câu trả lời')
        }}
        onClose={() => setWithdrawing(false)}
      />
    </>
  )
}

function Choice({ title, note, checked = false, disabled = false, onChange }: { title: string; note: string; checked?: boolean; disabled?: boolean; onChange?: () => void }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl bg-soft px-3.5 py-2.5 ${disabled ? '' : 'cursor-pointer hover:bg-apc-blue-pale'}`}>
      <input type="radio" name="consent" className="mt-1 h-5 w-5 shrink-0 accent-apc-blue" checked={checked} disabled={disabled} onChange={() => onChange?.()} />
      <span>
        <b className={disabled && !checked ? 'text-muted' : undefined}>{title}</b>
        <span className="block text-[14.5px] text-muted">{note}</span>
      </span>
    </label>
  )
}

const CANDIDATES_SHOWN = 8

/** Chọn vài cựu thành viên để đưa vào danh sách hỏi. */
export function AddAlumniDialog({ candidates, onClose, onSaved }: DialogProps & { candidates: AdminFaces['candidates'] }) {
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()
  const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replaceAll('đ', 'd')
  const found = candidates.filter((item) => plain(item.fullName).includes(plain(q)))
  // Người đã đánh dấu luôn còn trên màn, kể cả khi tìm sang tên khác.
  const shown = [...found.slice(0, CANDIDATES_SHOWN), ...candidates.filter((item) => chosen.includes(item.id) && !found.slice(0, CANDIDATES_SHOWN).includes(item))]
  const rest = found.length - Math.min(found.length, CANDIDATES_SHOWN)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || chosen.length === 0) return
    setPending(true)
    try {
      await api(`${FACES_API}/alumni`, { body: { contactIds: chosen } })
      onSaved()
      onClose()
      toast(`Đã thêm ${chosen.length} bạn, giờ bạn nhắn hỏi từng người nhé`)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa thêm được, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Đưa cựu thành viên lên web" onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-2 pb-3.5">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          {candidates.length > 0 ? (
            <>
              <SearchField label={`Tìm trong ${candidates.length} cựu thành viên`} value={q} onSearch={setQ} />
              {shown.map((item) => {
                const active = chosen.includes(item.id)
                return (
                  <label key={item.id} className={`flex min-h-[50px] cursor-pointer items-center gap-3.5 rounded-[10px] px-3.5 py-1.5 ${active ? 'bg-apc-blue-pale' : 'hover:bg-soft'}`}>
                    <input type="checkbox" className="h-[22px] w-[22px] shrink-0 accent-apc-blue" checked={active} onChange={() => setChosen((current) => (active ? current.filter((id) => id !== item.id) : [...current, item.id]))} />
                    <span className="min-w-0 leading-snug">
                      <b className="block">{item.fullName}</b>
                      {item.pastRole && <span className="text-[14.5px] text-muted">{item.pastRole}</span>}
                    </span>
                  </label>
                )
              })}
              <p className="px-1 text-[14.5px] text-muted">
                {found.length === 0 ? 'Tụi mình không thấy ai tên này. ' : rest > 0 ? `Còn ${rest} bạn nữa. ` : ''}Bạn ấy đồng ý rồi mới hiện lên web.
              </p>
            </>
          ) : (
            <p className="py-2 text-muted">Mọi cựu thành viên trong danh bạ đều đã có ở đây rồi. Bạn thêm người mới ở Thành viên, Cựu thành viên nhé.</p>
          )}
        </div>
        <FormActions pending={pending} disabled={chosen.length === 0}>
          <Icon name="publish" className="text-[20px]" />
          {chosen.length > 0 ? `Đưa lên web, ${chosen.length} bạn` : 'Chọn ít nhất một bạn'}
        </FormActions>
      </form>
    </AdminModal>
  )
}
