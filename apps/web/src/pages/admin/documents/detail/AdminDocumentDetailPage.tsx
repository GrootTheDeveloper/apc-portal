import { type FormEvent, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { safeHttpUrl } from '../../../../lib/content'
import { audienceBadge, audienceBody, audienceOf, type AudienceValue, daysLeft, shortDate } from '../../../../lib/documents'
import { AudienceField, FileField, type Uploaded } from '../fields'
import { type DocumentItem, type DocumentVersion, downloadUrl } from '../types'
import { useDocumentDepartments } from '../useDocumentDepartments'

const SQUARE = 'grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale'

export function AdminDocumentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const toast = useToast()
  const detail = useApi<DocumentItem>(id ? `/admin/documents/${id}` : null)
  const versions = useApi<DocumentVersion[]>(id ? `/admin/documents/${id}/versions` : null)
  const [dialog, setDialog] = useState<'version' | 'edit' | 'archive' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const document = detail.data

  function reload() {
    detail.reload()
    versions.reload()
  }

  /** Dùng lại bản cũ, lấy lại tài liệu đã cất: làm ngay vì làm lại được. */
  async function act(path: string, done: string) {
    if (!document) return
    setPending(true)
    setError('')
    try {
      await api(`/admin/documents/${id}${path}`, { method: 'POST', body: { updatedAt: document.updatedAt } })
      toast(done)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
      reload()
    }
  }

  async function archive(values: { reason: string }) {
    if (!document) return
    await api(`/admin/documents/${id}/archive`, { method: 'POST', body: { ...values, updatedAt: document.updatedAt } })
    toast('Đã cất tài liệu')
    navigate('/admin/documents', { replace: true })
  }

  const active = document?.status === 'ACTIVE'
  const link = document && !document.currentVersion ? safeHttpUrl(document.linkUrl) : null
  const current = document?.currentVersion
  const left = document?.restoreUntil ? daysLeft(document.restoreUntil) : 0

  return (
    <main>
      <Seo title={document?.title ?? 'Tài liệu'} description="Quản lý tài liệu nội bộ APC." path={`/admin/documents/${id}`} robots="noindex, nofollow" />
      <AsyncState loading={detail.loading || versions.loading} skeleton="record" error={detail.error ?? versions.error} empty={!document} emptyText="Tụi mình không tìm thấy tài liệu này." onRetry={reload}>
        {document && (
          <div className="person-box">
            <ModalTitle>{document.title}</ModalTitle>
            <p className="text-muted">
              {audienceBadge(document).label} xem được
              {!active && document.archivedAt && `. Đã cất ngày ${shortDate(document.archivedAt)}`}
            </p>
            {error && (
              <p role="alert" className="admin-note admin-note-red mt-2">
                {error}
              </p>
            )}
            {link ? (
              <p className="my-3">
                <a className={buttonClass('outline')} href={link} target="_blank" rel="noopener noreferrer">
                  <Icon name="open_in_new" className="text-[20px]" />
                  Mở liên kết
                </a>
              </p>
            ) : (
              <ul className="mt-2">
                {versions.data?.map((version) => {
                  const clean = version.storedFile.scanStatus === 'CLEAN'
                  return (
                    <li key={version.id} className="flex flex-wrap items-center gap-3 border-t border-[#d5dde8] py-2.5">
                      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-[9px] font-extrabold ${version.isCurrent ? 'bg-apc-blue text-paper' : 'bg-soft'}`}>
                        {version.versionNumber}
                      </span>
                      <div className="min-w-[9rem] flex-1">
                        <p className="font-extrabold">Bản {version.versionNumber}</p>
                        <p className="text-[14.5px] text-muted">
                          {shortDate(version.createdAt)}, {version.uploadedBy.fullName}
                        </p>
                        {version.note && <p className="text-[14.5px] [overflow-wrap:anywhere]">{version.note}</p>}
                      </div>
                      <div className="ml-auto flex items-center gap-2">
                        {!clean && <span className="admin-badge admin-badge-gold">Đang quét tệp</span>}
                        {version.isCurrent && <span className="admin-badge admin-badge-blue">Đang dùng</span>}
                        {!version.isCurrent && active && clean && (
                          <Button variant="outline" disabled={pending || detail.refreshing} onClick={() => act(`/versions/${version.id}/restore`, `Đã dùng lại bản ${version.versionNumber}`)}>
                            <Icon name="history" className="text-[20px]" />
                            Dùng lại bản này
                          </Button>
                        )}
                        {active && clean && (
                          <a className={SQUARE} href={downloadUrl(document.id, version.id)} aria-label={`Tải bản ${version.versionNumber}`} title="Tải bản này">
                            <Icon name="download" className="text-[22px]" />
                          </a>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="flex flex-wrap gap-2 border-t border-[#d5dde8] py-3">
              {active ? (
                <>
                  <Button variant="outline" onClick={() => setDialog('edit')}>
                    <Icon name="edit" className="text-[20px]" />
                    Đổi tên hoặc quyền xem
                  </Button>
                  <Button variant="outline" onClick={() => setDialog('archive')}>
                    <Icon name="inventory_2" className="text-[20px]" />
                    Cất tài liệu
                  </Button>
                </>
              ) : left > 0 ? (
                <Button variant="blue" disabled={pending || detail.refreshing} onClick={() => act('/restore', 'Đã lấy lại tài liệu')}>
                  <Icon name="undo" className="text-[20px]" />
                  Khôi phục
                </Button>
              ) : (
                <p className="text-muted">Tài liệu này đã cất quá 30 ngày nên không lấy lại được nữa.</p>
              )}
            </div>
            <div className="admin-actions">
              <ModalCloseButton>Đóng</ModalCloseButton>
              {active && current && (
                <Button onClick={() => setDialog('version')}>
                  <Icon name="upload_file" className="text-[20px]" />
                  Đưa bản mới
                </Button>
              )}
            </div>
          </div>
        )}
      </AsyncState>

      {document && current && dialog === 'version' && (
        <AdminModal small title="Đưa bản mới" onClose={() => setDialog(null)}>
          <NewVersionForm
            document={document}
            next={current.versionNumber + 1}
            onReload={reload}
            onSaved={() => {
              setDialog(null)
              toast(`Đã đưa bản ${current.versionNumber + 1} lên`)
              reload()
            }}
          />
        </AdminModal>
      )}
      {document && dialog === 'edit' && (
        <AdminModal small title="Đổi tên hoặc quyền xem" onClose={() => setDialog(null)}>
          <EditForm
            document={document}
            onReload={reload}
            onSaved={() => {
              setDialog(null)
              toast('Đã lưu thay đổi')
              reload()
            }}
          />
        </AdminModal>
      )}
      <ConfirmDialog
        open={dialog === 'archive'}
        title="Cất tài liệu này?"
        description={
          <>
            Mọi người sẽ không còn thấy <strong>{document?.title}</strong>. Trong 30 ngày, bạn lấy lại được ở mục Đã cất.
          </>
        }
        confirmLabel="Cất tài liệu"
        reason="optional"
        onConfirm={archive}
        onClose={() => setDialog(null)}
        onReload={reload}
      />
    </main>
  )
}

/** Lỗi chung của form trong hộp. Người khác vừa sửa thì lấy bản mới về, chữ đang gõ giữ nguyên. */
function FormAlert({ errors, onReload }: { errors: ReturnType<typeof useFormErrors>; onReload: () => void }) {
  if (!errors.message) return null
  return (
    <div role="alert" className="admin-note admin-note-red">
      <p>{errors.message}</p>
      {errors.stale && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onReload()
            errors.reset()
          }}
        >
          Tải lại
        </Button>
      )}
    </div>
  )
}

function NewVersionForm({ document, next, onSaved, onReload }: { document: DocumentItem; next: number; onSaved: () => void; onReload: () => void }) {
  const errors = useFormErrors()
  const [file, setFile] = useState<Uploaded | null>(null)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file) return errors.reject({ storedFileId: ['Bạn chọn tệp giúp tụi mình nhé.'] })
    setPending(true)
    try {
      await api(`/admin/documents/${document.id}/versions`, { body: { storedFileId: file.id, note, updatedAt: document.updatedAt } })
      onSaved()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa đưa được bản mới. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <form {...errors.form} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FileField value={file} onChange={setFile} error={errors.fields.storedFileId} />
      <label className="flex flex-col gap-1.5">
        <span className="font-extrabold">
          Bản này thay đổi gì <span className="font-normal text-muted">(nếu có)</span>
        </span>
        <input name="note" className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} aria-invalid={!!errors.fields.note} />
        <FieldError messages={errors.fields.note} />
      </label>
      <p className="text-[14.5px] text-muted">
        Tệp mới sẽ lưu thành bản {next}, còn bản {next - 1} vẫn được giữ nguyên để bạn dùng lại.
      </p>
      <FormAlert errors={errors} onReload={onReload} />
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={pending || errors.stale}>
          <Icon name="upload" className="text-[20px]" />
          {pending ? 'Đang đưa lên…' : 'Đưa lên'}
        </Button>
      </div>
    </form>
  )
}

function EditForm({ document, onSaved, onReload }: { document: DocumentItem; onSaved: () => void; onReload: () => void }) {
  const errors = useFormErrors()
  const { board, departments } = useDocumentDepartments()
  const initial: AudienceValue = { audience: audienceOf(document), departmentId: document.departmentId ?? '' }
  // Ô chưa đụng tới thì theo bản mới nhất, kể cả sau khi tải lại.
  const [typed, setTitle] = useState<string>()
  const [chosen, setAudience] = useState<AudienceValue>()
  const title = typed ?? document.title
  const audience = chosen ?? initial
  const [pending, setPending] = useState(false)
  const sameAudience = audience.audience === initial.audience && (audience.audience !== 'department' || audience.departmentId === initial.departmentId)
  useUnsaved(!pending && (title !== document.title || !sameAudience))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return errors.reject({ title: ['Bạn đặt tên cho tài liệu nhé.'] })
    if (audience.audience === 'department' && !audience.departmentId) return errors.reject({ departmentId: ['Bạn chọn một ban nhé.'] })
    setPending(true)
    try {
      // Không đổi người xem thì giữ nguyên phạm vi và vai đang đặt.
      const scope = sameAudience ? { scope: document.scope, departmentId: document.departmentId } : audienceBody(audience)
      await api(`/admin/documents/${document.id}`, { method: 'PATCH', body: { title, category: document.category, ...scope, updatedAt: document.updatedAt } })
      onSaved()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <form {...errors.form} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 font-extrabold">
        Tên hiển thị cho mọi người
        <input name="title" className={`${inputClass} font-normal`} value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} aria-invalid={!!errors.fields.title} />
        <FieldError messages={errors.fields.title} />
      </label>
      <AudienceField value={audience} onChange={setAudience} board={board} departments={departments} error={errors.fields.departmentId} />
      <FormAlert errors={errors} onReload={onReload} />
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={pending || errors.stale}>
          {pending ? 'Đang lưu…' : 'Lưu'}
        </Button>
      </div>
    </form>
  )
}
