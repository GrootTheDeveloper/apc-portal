import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import type { CropOptions } from '../../../components/CropDialog'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { SaveNote } from '../../../components/PublishBar'
import { useApi } from '../../../hooks/useApi'
import { useAutoSave } from '../../../hooks/useAutoSave'
import type { EditorMessage, FrameMessage } from '../../../hooks/useSiteSource'
import { api, type Page } from '../../../lib/api'
import { pathErrors } from '../../../lib/formErrors'
import { faqOf, FIELD_HINTS, SECTION_NOTES, SITE_PATHS, SITE_TEXT, type SitePageKey, stepsHelp } from '../../../lib/siteText'
import type { RecruitmentRound } from '../../recruitment/types'
import { NotFound } from '../../NotFound'
import { type Published, PublishDialog, PublishedDialog } from './PublishFlow'
import { BrowserDots, SiteFrame } from './SiteFrame'
import { type Change, contentOf, type PageDetail, type SiteField, toggle, WEBSITE } from './types'

const PAGES: { key: SitePageKey; title: string }[] = [
  { key: 'home', title: 'Trang chủ' },
  { key: 'about', title: 'Giới thiệu' },
  { key: 'join', title: 'Gia nhập APC' },
]
const isPage = (value: string | undefined): value is SitePageKey => PAGES.some((page) => page.key === value)

/** Sửa một trang của website (PAGE-MGT-WEB-02): cột mục, trang thật ở giữa, ô sửa bên phải; tự lưu nháp. */
export function SiteEditorPage() {
  const { page } = useParams()
  return isPage(page) ? <Loader key={page} page={page} /> : <NotFound compact home={WEBSITE} />
}

function Loader({ page }: { page: SitePageKey }) {
  const detail = useApi<PageDetail>(`${WEBSITE}/pages/${page}`)
  if (detail.data) return <Editor detail={detail.data} />
  return (
    <main className="mx-auto max-w-[900px] p-4">
      <Link to={WEBSITE} className={buttonClass('outline', 'mb-4')}>
        <Icon name="arrow_back" className="text-[20px]" />
        Thoát
      </Link>
      <AsyncState loading={detail.loading} skeleton="record" error={detail.error} empty={false} onRetry={detail.reload}>
        {null}
      </AsyncState>
    </main>
  )
}

function Editor({ detail }: { detail: PageDetail }) {
  const page = detail.key
  const defaults = SITE_TEXT[page]
  const navigate = useNavigate()
  const [typed, setTyped] = useState(detail.text)
  const [hidden, setHidden] = useState(detail.hidden)
  const [changes, setChanges] = useState<Change[]>(detail.changes)
  const [selected, setSelected] = useState<string | null>(null)
  const [screen, setScreen] = useState<1280 | 390>(1280)
  const [asking, setAsking] = useState(false)
  const [published, setPublished] = useState<Published | null>(null)
  const updatedAt = useRef(detail.updatedAt)
  const [savedAt, setSavedAt] = useState(detail.updatedAt)

  const content = useMemo(() => contentOf(typed, hidden, detail.sections, defaults), [typed, hidden, detail.sections, defaults])
  const save = useAutoSave(content, async (value) => {
    const saved = await api<{ changes: Change[]; updatedAt: string }>(`${WEBSITE}/pages/${page}`, { method: 'PUT', body: { ...value, updatedAt: updatedAt.current } })
    updatedAt.current = saved.updatedAt
    setSavedAt(saved.updatedAt)
    setChanges(saved.changes)
  })
  const errors = pathErrors(save.error)

  const read = (key: string) => typed[key] ?? defaults[key] ?? ''
  const section = detail.sections.find((item) => item.key === selected)
  const pageState = { key: page, title: detail.title, changes, updatedAt: savedAt }

  async function askPublish() {
    // Lưu nốt chữ vừa gõ để danh sách chỗ đổi trong hộp là đủ.
    await save.flush().then(() => setAsking(true), () => {})
  }

  return (
    <div className="flex h-dvh flex-col bg-paper">
      <header className="flex flex-wrap items-center gap-2.5 border-b border-[var(--line)] px-4 py-2.5 max-sm:pb-0">
        <Link to={WEBSITE} className={buttonClass('outline')}>
          <Icon name="arrow_back" className="text-[20px]" />
          Thoát
        </Link>
        <h1 className="sr-only">Sửa trang {detail.title}</h1>
        <label className="relative">
          <span className="sr-only">Trang đang sửa</span>
          <select value={page} onChange={(event) => void navigate(`${WEBSITE}/edit/${event.target.value}`)} className="min-h-11 cursor-pointer appearance-none rounded-[10px] bg-apc-blue-pale py-2 pl-4 pr-10 text-[16px] font-extrabold text-apc-blue-deep">
            {PAGES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.title}
              </option>
            ))}
          </select>
          <Icon name="arrow_drop_down" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[24px] text-apc-blue-deep" />
        </label>
        <div className="mx-auto flex items-center gap-4 max-lg:hidden">
          <div role="group" aria-label="Xem trên" className="flex rounded-xl bg-soft p-[3px]">
            {([[1280, 'computer', 'Máy tính'], [390, 'smartphone', 'Điện thoại']] as const).map(([width, icon, label]) => (
              <button key={width} type="button" aria-label={label} title={label} aria-pressed={screen === width} onClick={() => setScreen(width)} className={`grid h-10 w-10 place-items-center rounded-[10px] ${screen === width ? 'bg-ink text-paper' : 'hover:bg-apc-blue-pale'}`}>
                <Icon name={icon} />
              </button>
            ))}
          </div>
          <VersionsLink />
        </div>
        <div className="publish-bar max-lg:ml-auto">
          <SaveNote save={save} since={savedAt} />
          <a href={`${SITE_PATHS[page]}?preview=draft`} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
            <Icon name="visibility" className="text-[20px]" />
            Xem như khách
            <span className="sr-only"> (mở tab mới)</span>
          </a>
          <Button type="button" disabled={changes.length === 0 && !save.dirty} title={changes.length === 0 && !save.dirty ? 'Chưa có gì mới để đưa lên' : undefined} onClick={() => void askPublish()}>
            <Icon name="publish" className="text-[20px]" />
            Đưa lên web
          </Button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[262px_minmax(0,1fr)_340px]">
        <nav aria-label="Các mục trên trang" className={`overflow-y-auto border-r border-[var(--line)] px-3 pb-28 pt-4 lg:pb-6 ${section ? 'max-lg:hidden' : ''}`}>
          <h2 className="mb-2 px-1.5 font-display text-[19px] font-bold leading-tight">Các mục trên trang</h2>
          <ul>
            {detail.sections.map((item) => {
              const off = hidden.includes(item.key)
              const note = sectionNote(page, item.key, read)
              return (
                <li key={item.key} className={`flex min-h-[48px] items-center rounded-[10px] ${selected === item.key ? 'bg-apc-blue-pale' : 'hover:bg-soft'}`}>
                  <button type="button" aria-current={selected === item.key ? 'true' : undefined} onClick={() => setSelected(item.key)} className={`min-h-[48px] flex-1 px-3.5 py-1 text-left leading-tight ${off ? 'text-muted' : ''}`}>
                    <b className={off ? 'line-through' : ''}>{item.title}</b>
                    {(off || note) && <span className="block text-[14px] text-muted">{off ? 'đang ẩn' : note}</span>}
                  </button>
                  <button type="button" aria-pressed={!off} aria-label={`Hiện mục ${item.title} trên web`} title={off ? 'Hiện lại mục này' : 'Ẩn mục này'} onClick={() => setHidden((list) => toggle(list, item.key))} className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] hover:bg-paper">
                    <Icon name={off ? 'visibility_off' : 'visibility'} className={`text-[21px] ${off ? 'text-muted' : ''}`} />
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 px-2 text-[14.5px] text-muted">Với các mục có chữ "tự lấy" hoặc "lấy từ", bạn bấm vào sẽ thấy nút mở đúng chỗ sửa.</p>
          <p className="px-2 lg:hidden">
            <VersionsLink />
          </p>
        </nav>

        <Preview page={page} content={content} section={selected} label={section?.title ?? ''} screen={screen} onSection={setSelected} />

        <aside aria-label="Sửa mục đang chọn" className={`overflow-y-auto border-l border-[var(--line)] px-[18px] pb-28 pt-3.5 lg:pb-8 ${section ? '' : 'max-lg:hidden'}`}>
          {section ? (
            <>
              <div className="mb-3 flex items-center gap-3">
                <h2 className="min-w-0 flex-1 font-display text-[23px] font-bold leading-tight">{section.title}</h2>
                <button type="button" aria-label="Đóng mục này" onClick={() => setSelected(null)} className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-soft hover:bg-apc-blue-pale">
                  <Icon name="close" />
                </button>
              </div>
              {save.error?.status === 422 && Object.keys(errors).every((key) => !key.startsWith(`text.${section.key}.`)) && (
                <p role="alert" className="admin-note admin-note-red mb-3">
                  {save.error.message}
                </p>
              )}
              <div className="grid gap-4">
                {fieldsShown(section.fields, section.key, read).map((field) => {
                  const key = `${section.key}.${field.key}`
                  return <Field key={key} name={key} crop={page === 'home' ? HOME_CROP : undefined} field={field} value={read(key)} fallback={defaults[key] ?? ''} errors={errors[`text.${key}`]} onChange={(value) => setTyped((current) => ({ ...current, [key]: value }))} />
                })}
              </div>
              {section.key === 'faq' && <AddQuestion fields={section.fields} read={read} onAdd={(key) => setTyped((current) => ({ ...current, [key]: 'Câu hỏi mới' }))} />}
              <SectionHelp page={page} section={section.key} boxed={section.fields.length === 0} />
            </>
          ) : (
            <p className="rounded-xl bg-soft px-4 py-3">Bạn bấm vào một mục trên trang hoặc ở cột bên trái để sửa chữ, đổi ảnh. Tụi mình tự lưu nháp, khách chỉ thấy khi bạn bấm Đưa lên web.</p>
          )}
        </aside>
      </main>

      <PublishDialog
        open={asking}
        pages={[pageState]}
        prepare={async () => {
          await save.flush()
          return [{ ...pageState, updatedAt: updatedAt.current }]
        }}
        onClose={() => setAsking(false)}
        onDone={(done) => {
          setPublished(done)
          setChanges([])
          // Đưa lên xong thì mốc sửa của trang đã đổi: lấy lại để lần lưu sau không bị coi là đè lên người khác.
          void api<PageDetail>(`${WEBSITE}/pages/${page}`).then((fresh) => {
            updatedAt.current = fresh.updatedAt
            setSavedAt(fresh.updatedAt)
          }, () => {})
        }}
        onReload={() => window.location.reload()}
      />
      {published && <PublishedDialog published={published} onClose={() => setPublished(null)} />}
    </div>
  )
}

const VersionsLink = () => (
  <Link to={`${WEBSITE}#versions`} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
    <Icon name="history" className="text-[20px]" />
    Các bản trước
  </Link>
)

function sectionNote(page: SitePageKey, section: string, read: (key: string) => string) {
  const { note } = SECTION_NOTES[page][section] ?? {}
  if (note) return note
  if (page !== 'join') return undefined
  if (section === 'faq') return `${faqOf(read).length} câu`
  if (section === 'reasons') return '3 ý'
  if (section === 'needs') return `${[1, 2, 3].filter((n) => read(`needs.need${n}`)).length} ý`
  return undefined
}

/** Câu hỏi hay gặp có tám chỗ, chỉ hiện những câu đang dùng. */
const fieldsShown = (fields: SiteField[], section: string, read: (key: string) => string) =>
  section === 'faq' ? fields.filter((field) => !/\d$/.test(field.key) || read(`faq.ask${field.key.slice(-1)}`) || read(`faq.answer${field.key.slice(-1)}`)) : fields

function AddQuestion({ fields, read, onAdd }: { fields: SiteField[]; read: (key: string) => string; onAdd: (key: string) => void }) {
  const free = fields.find((field) => field.key.startsWith('ask') && !read(`faq.${field.key}`) && !read(`faq.answer${field.key.slice(3)}`))
  if (!free) return null
  return (
    <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => onAdd(`faq.${free.key}`)}>
      <Icon name="add" className="text-[20px]" />
      Thêm một câu
    </Button>
  )
}

/** Ảnh nền trang chủ phủ gần kín màn, và không phải ảnh hiện khi chia sẻ link. */
const HOME_CROP: CropOptions = { ratio: 16 / 9, card: { label: 'Trên máy tính' } }

function Field({ name, field, value, fallback, errors, crop, onChange }: { name: string; field: SiteField; crop: CropOptions | undefined; value: string; fallback: string; errors: string[] | undefined; onChange: (value: string) => void }) {
  const hint = FIELD_HINTS[name]
  if (field.kind === 'image') {
    return (
      <div>
        <p className="mb-1.5 font-extrabold">{field.label}</p>
        <img src={value.startsWith('/api/') ? `${value}?w=480` : value} alt="" className="mb-2 h-[150px] w-full rounded-xl bg-soft object-cover" />
        <div className="flex flex-wrap items-start gap-2">
          <FileUpload purpose="CONTENT_IMAGE" compact label="Đổi ảnh" crop={crop} onUploaded={(id) => onChange(`/api/public/files/${id}`)} />
          {value !== fallback && (
            <Button type="button" variant="text" onClick={() => onChange(fallback)}>
              Dùng lại ảnh gốc
            </Button>
          )}
        </div>
        <FieldError messages={errors} />
      </div>
    )
  }
  const shared = {
    name,
    value,
    maxLength: field.max,
    // Ô không được trống thì xóa hết là quay về lời gốc, nên lời gốc hiện mờ trong ô.
    placeholder: field.blank ? undefined : fallback,
    'aria-invalid': !!errors,
    className: `${inputClass} font-semibold`,
  }
  return (
    <label className={labelClass}>
      <span>{field.label}</span>
      {hint && <span className="text-[14.5px] font-normal text-muted">{hint}</span>}
      {field.kind === 'text' ? <textarea rows={Math.min(9, Math.max(3, Math.ceil(value.length / 34)))} {...shared} onChange={(event) => onChange(event.target.value)} /> : <input autoComplete="off" {...shared} onChange={(event) => onChange(event.target.value)} />}
      <FieldError messages={errors} />
    </label>
  )
}

/** Mục nào web tự lấy nội dung thì nói rõ lấy ở đâu, kèm nút mở đúng chỗ đó. `boxed`: mục không có ô nào để sửa, lời này là nội dung chính. */
function SectionHelp({ page, section, boxed }: { page: SitePageKey; section: string; boxed: boolean }) {
  const steps = page === 'join' && section === 'steps'
  const rounds = useApi<Page<RecruitmentRound>>(steps ? '/public/recruitment-rounds' : null)
  const { help, source } = SECTION_NOTES[page][section] ?? {}
  const text = steps ? stepsHelp(rounds.data?.items[0]?.clubYear) : help
  if (!text) return null
  return (
    <div className={`grid gap-3.5 ${boxed ? '' : 'mt-3.5'}`}>
      <p className={boxed ? 'rounded-xl bg-soft px-3.5 py-3' : 'text-[15px] text-muted'}>{text}</p>
      {source && (
        <Link to={source.to} className={buttonClass('outline', 'w-full')}>
          <Icon name="open_in_new" className="text-[20px]" />
          {source.label}
        </Link>
      )}
    </div>
  )
}

type PreviewProps = { page: SitePageKey; content: EditorMessage['content']; section: string | null; label: string; screen: 1280 | 390; onSection: (section: string) => void }

/** Trang thật với đúng những chữ đang gõ; bấm vào mục nào trên trang là chọn mục đó. */
function Preview({ page, content, section, label, screen, onSection }: PreviewProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(0)
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return
      const message = event.data as FrameMessage | null
      if (message?.type === 'apc-site-ready') setReady((count) => count + 1)
      if (message?.type === 'apc-site-section') onSection(message.section)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onSection])
  useEffect(() => {
    if (ready === 0) return
    frame.current?.contentWindow?.postMessage({ type: 'apc-site-draft', page, content, section, label } satisfies EditorMessage, window.location.origin)
  }, [ready, page, content, section, label])

  const props = { ref: frame, src: `${SITE_PATHS[page]}?preview=edit`, title: 'Trang web đang sửa' }
  return (
    <div className="grid min-h-0 justify-items-center bg-[#E3EAF4] px-[22px] pt-[22px] max-lg:hidden">
      {screen === 1280 ? (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-t-2xl">
          <BrowserDots />
          <SiteFrame key="may-tinh" screen={1280} {...props} className="min-h-0 flex-1" />
        </div>
      ) : (
        <div className="h-full w-[404px] max-w-full overflow-hidden rounded-t-[34px] border-[7px] border-b-0 border-ink bg-ink">
          <SiteFrame key="dien-thoai" screen={390} {...props} className="h-full rounded-t-[27px]" />
        </div>
      )}
    </div>
  )
}
