import { type ReactNode, useRef, useState } from 'react'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { SaveNote } from '../../../components/PublishBar'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useAutoSave } from '../../../hooks/useAutoSave'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { pathErrors } from '../../../lib/formErrors'
import { type Published, PublishDialog, PublishedDialog } from './PublishFlow'
import { TermCard } from './TermCard'
import { type Change, type Settings, type SettingsDetail, WEBSITE } from './types'

const DEFAULT_SHARE_IMAGE = '/assets/home/photos/hero.jpg'
/** Các ô còn lại là thông tin CLB, chỉ Ban Chủ nhiệm đổi. */
const shareOnly = ({ shareTitle, shareText, shareImage, indexable }: Settings) => ({ shareTitle, shareText, shareImage, indexable })
const small = (src: string) => (src.startsWith('/api/') ? `${src}?w=960` : src)

/** Thiết lập website (PAGE-MGT-WEB-03): tên, liên hệ, fanpage, người phụ trách dữ liệu, thẻ chia sẻ. Tự lưu nháp rồi mới đưa lên. */
export function SiteSettingsPage() {
  const detail = useApi<SettingsDetail>(`${WEBSITE}/pages/settings`)
  return (
    <main>
      <AsyncState loading={detail.loading} error={detail.error} empty={false} onRetry={detail.reload}>
        {detail.data && <SettingsForm detail={detail.data} />}
      </AsyncState>
    </main>
  )
}

function SettingsForm({ detail }: { detail: SettingsDetail }) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [values, setValues] = useState(detail.values)
  const [changes, setChanges] = useState<Change[]>(detail.changes)
  const [asking, setAsking] = useState(false)
  const [published, setPublished] = useState<Published | null>(null)
  const updatedAt = useRef(detail.updatedAt)
  const [savedAt, setSavedAt] = useState(detail.updatedAt)
  const save = useAutoSave(values, async (value) => {
    const saved = await api<{ changes: Change[]; updatedAt: string }>(`${WEBSITE}/pages/settings`, { method: 'PUT', body: { values: isBoard ? value : shareOnly(value), updatedAt: updatedAt.current } })
    updatedAt.current = saved.updatedAt
    setSavedAt(saved.updatedAt)
    setChanges(saved.changes)
  })
  /** Đưa lên web hay đổi ngày hết nhiệm kỳ thì mốc sửa đã đổi: lấy lại để lần lưu sau không bị coi là đè lên người khác. */
  const refreshStamp = () =>
    api<SettingsDetail>(`${WEBSITE}/pages/settings`).then(
      (fresh) => {
        updatedAt.current = fresh.updatedAt
        setSavedAt(fresh.updatedAt)
      },
      () => {},
    )
  const errors = pathErrors(save.error)
  const set = (patch: Partial<Settings>) => setValues((current) => ({ ...current, ...patch }))
  const nothingNew = changes.length === 0 && !save.dirty
  const page = { key: 'settings' as const, title: 'Thiết lập', changes, updatedAt: savedAt }

  type TextKey = { [K in keyof Settings]: Settings[K] extends string ? K : never }[keyof Settings]
  const text = (key: TextKey, label: string, more: { hint?: string; max: number; inputMode?: 'url' | 'email' } = { max: 200 }) => (
    <label className={labelClass}>
      {label}
      {more.hint && <span className="text-[14.5px] font-normal text-muted">{more.hint}</span>}
      <input name={key} autoComplete="off" maxLength={more.max} inputMode={more.inputMode} value={values[key]} aria-invalid={!!errors[`values.${key}`]} onChange={(event) => set({ [key]: event.target.value })} className={`${inputClass} font-semibold`} />
      <FieldError messages={errors[`values.${key}`]} />
    </label>
  )
  const person = (key: 'fanpageOwnerId' | 'fanpageBackupId' | 'dataOwnerId' | 'dataBackupId', label: string, publicName = false) => {
    const chosen = detail.people.find((item) => item.id === values[key])
    return (
      <label className={labelClass}>
        {label}
        <select name={key} value={values[key]} aria-invalid={!!errors[`values.${key}`]} onChange={(event) => set({ [key]: event.target.value })} className={`${inputClass} font-semibold`}>
          <option value="">Chưa chọn</option>
          {detail.people.map((item) => (
            <option key={item.id} value={item.id}>
              {item.fullName}
            </option>
          ))}
        </select>
        {publicName && chosen && !chosen.named && <span className="text-[14.5px] font-normal text-muted">Bạn ấy chưa đồng ý hiện tên trên web, nên khách chỉ thấy vai.</span>}
        <FieldError messages={errors[`values.${key}`]} />
      </label>
    )
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[30px] font-bold leading-tight">Thiết lập</h1>
        <div className="publish-bar">
          <SaveNote save={save} since={savedAt} />
          <a href="/about?preview=draft" target="_blank" rel="noreferrer" className={buttonClass('outline')}>
            <Icon name="visibility" className="text-[20px]" />
            Xem như khách
            <span className="sr-only"> (mở tab mới)</span>
          </a>
          <Button type="button" disabled={nothingNew} title={nothingNew ? 'Chưa có gì mới để đưa lên' : undefined} onClick={() => void save.flush().then(() => setAsking(true), () => {})}>
            <Icon name="publish" className="text-[20px]" />
            Đưa lên web
          </Button>
        </div>
      </div>

      {!isBoard && (
        <p className="admin-note flex items-center gap-2">
          <Icon name="info" />
          Bạn sửa được phần Khi chia sẻ link và tìm trên Google. Các phần còn lại là thông tin CLB, do Ban Chủ nhiệm sửa.
        </p>
      )}
      {/* Không phải <form>: hộp đổi ngày hết nhiệm kỳ có form riêng, mà form không lồng nhau được. */}
      <div className="grid items-start gap-[18px] lg:grid-cols-2">
        <fieldset disabled={!isBoard} className="grid min-w-0 gap-[18px]">
          <Card title="Tên và liên hệ">
            <div className="flex items-center gap-3.5">
              <span className="grid h-[72px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-xl bg-soft p-2">
                {values.logo ? (
                  <img src={small(values.logo)} alt="Logo đang dùng" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span role="img" aria-label="Logo gốc của APC" className="mark-stack w-[46px]">
                    {['red', 'gold', 'blue'].map((color) => (
                      <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
                    ))}
                  </span>
                )}
              </span>
              <FileUpload purpose="CONTENT_IMAGE" compact disabled={!isBoard} label="Đổi logo" onUploaded={(id) => set({ logo: `/api/public/files/${id}` })} />
              {values.logo && (
                <Button type="button" variant="text" onClick={() => set({ logo: '' })}>
                  Dùng lại logo gốc
                </Button>
              )}
            </div>
            <FieldError messages={errors['values.logo']} />
            {text('name', 'Tên CLB')}
            {text('description', 'Một câu giới thiệu', { max: 5000 })}
            <Pair>
              {text('fanpage', 'Fanpage, kênh liên lạc chính', { max: 2048, inputMode: 'url' })}
              {text('contactEmail', 'Email', { max: 200, inputMode: 'email' })}
            </Pair>
            <Pair>
              {text('place', 'Chỗ sinh hoạt', { max: 120 })}
              {text('office', 'Văn phòng Khoa', { max: 300 })}
            </Pair>
            <Pair>
              <label className={labelClass}>
                Năm bắt đầu
                <input name="foundedYear" inputMode="numeric" autoComplete="off" maxLength={4} value={values.foundedYear ?? ''} aria-invalid={!!errors['values.foundedYear']} onChange={(event) => set({ foundedYear: Number(event.target.value.replace(/\D/g, '')) || null })} className={`${inputClass} font-semibold`} />
                <FieldError messages={errors['values.foundedYear']} />
              </label>
            </Pair>
            {text('umtojUrl', 'Địa chỉ UMTOJ', { max: 2048, inputMode: 'url', hint: 'Nếu để trống, các nút UMTOJ trên web sẽ báo là đang bổ sung link' })}
          </Card>

          <Card title="Fanpage và nhóm Zalo" note="Khách ghé web sẽ nhắn fanpage hoặc gửi email. Vì nhóm Zalo chỉ dành cho thành viên nên bạn tránh dán link nhóm lên web nhé.">
            {text('zaloUrl', 'Link nhóm Zalo cả CLB', { max: 2048, inputMode: 'url', hint: 'Chỉ thành viên đã đăng nhập mới thấy' })}
            <Pair>
              {person('fanpageOwnerId', 'Người trả lời fanpage')}
              {person('fanpageBackupId', 'Người thay thế')}
            </Pair>
          </Card>
        </fieldset>

        {/* Người chỉ sửa phần chia sẻ link thì phần đó đứng đầu. */}
        <div className={`grid gap-[18px] ${isBoard ? '' : 'max-lg:order-first'}`}>
          <fieldset disabled={!isBoard} className={`min-w-0 ${isBoard ? '' : 'order-last'}`}>
            <Card title="Người phụ trách dữ liệu cá nhân" note="Tên hai bạn sẽ hiển thị ở trang Quyền riêng tư để mọi người liên hệ khi cần xem hoặc xóa dữ liệu.">
              <Pair>
                {person('dataOwnerId', 'Người phụ trách', true)}
                {person('dataBackupId', 'Người thay thế', true)}
              </Pair>
            </Card>
          </fieldset>

          <Card title="Khi chia sẻ link và tìm trên Google">
            <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-soft">
              <img src={small(values.shareImage || DEFAULT_SHARE_IMAGE)} alt="Ảnh hiện khi chia sẻ link" className="aspect-[532/236] w-full object-cover object-[80%_50%]" />
              <div className="px-4 py-2.5">
                <b className="block text-[17px]">{values.shareTitle}</b>
                <span className="text-muted">{values.shareText}</span>
              </div>
            </div>
            {text('shareTitle', 'Tiêu đề', { max: 100 })}
            {text('shareText', 'Mô tả', { max: 200 })}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <FileUpload purpose="CONTENT_IMAGE" compact label="Đổi ảnh" onUploaded={(id) => set({ shareImage: `/api/public/files/${id}` })} />
                {values.shareImage && (
                  <Button type="button" variant="text" onClick={() => set({ shareImage: '' })}>
                    Dùng lại ảnh gốc
                  </Button>
                )}
              </div>
              <Switch label="Cho Google tìm thấy" checked={values.indexable} onChange={(indexable) => set({ indexable })} />
            </div>
            <FieldError messages={errors['values.shareImage']} />
          </Card>

          {isBoard && <TermCard onSaved={refreshStamp} />}
        </div>
      </div>

      <PublishDialog
        open={asking}
        pages={[page]}
        prepare={async () => {
          await save.flush()
          return [{ ...page, updatedAt: updatedAt.current }]
        }}
        onClose={() => setAsking(false)}
        onDone={(done) => {
          setPublished(done)
          setChanges([])
          void refreshStamp()
        }}
        onReload={() => window.location.reload()}
      />
      {published && <PublishedDialog published={published} onClose={() => setPublished(null)} />}
    </>
  )
}

const Card = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="rounded-2xl border border-[var(--line)] px-[18px] pb-[18px] pt-3.5">
    <h2 className="font-display text-[21px] font-bold leading-tight">{title}</h2>
    {note && <p className="mt-1.5 text-[15px] text-muted">{note}</p>}
    <div className="mt-3.5 grid gap-3.5">{children}</div>
  </section>
)

const Pair = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-3 sm:grid-cols-2">{children}</div>
