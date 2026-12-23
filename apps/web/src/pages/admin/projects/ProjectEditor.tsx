import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PublishBar, SaveNote } from '../../../components/PublishBar'
import { RecordBar } from '../../../components/Record'
import { SortHandle } from '../../../components/SortHandle'
import { Switch } from '../../../components/Switch'
import { useAutoSave } from '../../../hooks/useAutoSave'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { fieldErrors } from '../../../lib/formErrors'
import { uploadedImage } from '../../../lib/image'
import { moveItem } from '../../../lib/moveItem'
import { projectImage, type ProjectStage, STAGES } from '../../../lib/project'
import { ProjectHead } from './ProjectHead'
import { addTechnologies, type AdminProjectDetail, EMPTY_PROJECT, namesText, projectChanges, projectValues, PROJECTS, type ProjectValues } from './projects'

type FeatureRow = { id: string; title: string; text: string }
const MAX_FEATURES = 12
const headingClass = 'text-[15.5px] font-extrabold'
const optional = <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>

/** Tab Hiện trên web, dùng cho cả dự án mới lẫn dự án đang có. */
export function ProjectEditor({ project: initial }: { project?: AdminProjectDetail }) {
  const toast = useToast()
  const [project, setProject] = useState(initial)
  const [values, setValues] = useState<ProjectValues>(() => (initial ? projectValues(initial) : EMPTY_PROJECT))
  // Mỗi mục cần mã riêng để kéo đổi chỗ mà ô đang gõ không nhảy.
  const [features, setFeatures] = useState<FeatureRow[]>(() => values.features.map((feature) => ({ ...feature, id: crypto.randomUUID() })))
  const [changingImage, setChangingImage] = useState(false)
  const [busy, setBusy] = useState(false)
  /** bản mới nhất từ API: các lần lưu nối nhau không chờ React vẽ lại */
  const current = useRef(initial)
  /** cùng khóa cho mọi lần thử tạo dự án: rớt mạng rồi thử lại thì nhận đúng dự án đã tạo, không thành hai */
  const [createKey] = useState(() => crypto.randomUUID())
  const update = (patch: Partial<ProjectValues>) => setValues((previous) => ({ ...previous, ...patch }))
  const updateFeature = (id: string, patch: Partial<FeatureRow>) => setFeatures((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  function keep(next: AdminProjectDetail) {
    current.current = next
    setProject(next)
  }

  // Dòng trống thì bỏ qua; dòng có mô tả mà chưa có tên thì chờ điền tên.
  const written = features.filter((row) => row.title.trim() || row.text.trim())
  const unnamed = written.some((row) => !row.title.trim())
  const value: ProjectValues = { ...values, features: written.map(({ title, text }) => ({ title: title.trim(), text: text.trim() })) }

  const autoSave = useAutoSave(
    value,
    async (next) => {
      const { current: known } = current
      const patch = async (on: AdminProjectDetail) => keep(await api<AdminProjectDetail>(`${PROJECTS}/${on.id}`, { method: 'PATCH', body: { ...next, updatedAt: on.updatedAt } }))
      if (known) return patch(known)
      const created = await api<AdminProjectDetail>(PROJECTS, { body: next, headers: { 'Idempotency-Key': createKey } })
      keep(created)
      // Đổi địa chỉ mà không qua router: chuyển route sẽ dựng lại trang, mất chữ đang gõ.
      window.history.replaceState(window.history.state, '', `${PROJECTS}/${created.id}`)
      // Dự án đã tạo từ lần thử trước thì chưa có chữ gõ thêm sau đó.
      if (projectChanges(next, projectValues(created)).length > 0) await patch(created)
    },
    values.title.trim() !== '' && !unnamed,
  )
  // Mở dự án ra là biết bản này lưu lúc nào, chưa cần sửa gì.
  const save = { ...autoSave, savedAt: autoSave.savedAt ?? (initial ? new Date(initial.updatedAt) : null) }
  const fields = fieldErrors(save.error)

  async function act(action: 'publish' | 'unpublish') {
    const known = current.current!
    keep(await api<AdminProjectDetail>(`${PROJECTS}/${known.id}/status`, { method: 'PATCH', body: { action, updatedAt: known.updatedAt } }))
    toast(action === 'unpublish' ? 'Đã ẩn dự án khỏi web' : live ? 'Đã đưa bản mới lên web' : 'Dự án đã lên web')
  }

  async function toggle(shown: boolean) {
    if (busy) return
    setBusy(true)
    try {
      await save.flush()
      await act(shown ? 'publish' : 'unpublish')
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.')
    } finally {
      setBusy(false)
    }
  }

  const live = project?.live ?? null
  // So bằng bản máy chủ vừa lưu, vì máy chủ có sửa lại chữ (thêm https:// cho link).
  const changes = live ? projectChanges(save.dirty ? value : projectValues(project!), live) : []
  const people = project?.members ?? []
  const named = people.filter((person) => person.showsName).length
  const locked = !!project && !project.canEdit
  const missing = !values.title.trim()
    ? 'Bạn đặt tên dự án trước, tụi mình sẽ tự lưu giúp bạn.'
    : unnamed
      ? 'Bạn đặt tên cho mục vừa thêm ở phần Dự án có gì nhé.'
      : !values.summary.trim()
        ? 'Bạn viết một câu cho thẻ dự án rồi mình đưa lên web nhé.'
        : undefined
  const blocked = missing ?? (live && changes.length === 0 ? 'Khách đang xem đúng bản này rồi.' : undefined)
  const image = projectImage(values.thumbnailUrl)
  const internalTo = `${PROJECTS}/${project?.id}/internal`

  return (
    <>
      {/* Dự án vừa tạo ngay trên trang này: khung chưa biết mã nên trang tự gắn hai tab. */}
      {!initial && project && (
        <RecordBar
          tabs={[
            { label: 'Hiện trên web', icon: 'language', to: `${PROJECTS}/${project.id}`, active: true },
            { label: 'Nội bộ', icon: 'home', to: internalTo, active: false },
          ]}
        />
      )}
      <ProjectHead
        project={{ id: '', slug: '', status: 'DRAFT', ...project, title: values.title.trim() || 'Dự án mới', summary: values.summary, stage: values.stage }}
        menu={!!project}
        memberCount={people.length}
        before={save.flush}
        onChanged={keep}
      >
        {locked ? null : project && !project.canPublish ? (
          <div className="publish-bar">
            <SaveNote save={save} />
            <a href={`${PROJECTS}/${project.id}/preview`} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
              <Icon name="visibility" className="text-[20px]" />
              Xem như khách
              <span className="sr-only"> (mở tab mới)</span>
            </a>
          </div>
        ) : (
          <PublishBar
            save={save}
            {...(project ? { previewTo: `${PROJECTS}/${project.id}/preview` } : {})}
            label="Đưa lên web"
            changes={live ? changes : [{ title: 'Lên trang Dự án', note: people.length > 0 ? `${namesText(people.length, named)}.` : 'Bạn khai người làm ở tab Nội bộ để trang có tên nhóm nhé.' }]}
            {...(live ? {} : { intro: 'Đưa lên rồi thì dự án sẽ:' })}
            blocked={blocked}
            onPublish={() => act('publish')}
          />
        )}
      </ProjectHead>

      {project?.status === 'PUBLISHED' && locked && <p className="admin-note admin-note-gold">Dự án đang ở trên web nên chỉ Ban Chủ nhiệm sửa được. Bạn cần đổi gì thì nhắn Ban Chủ nhiệm giúp tụi mình nhé.</p>}

      <fieldset disabled={locked} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:gap-x-[26px]">
        <legend className="sr-only">Nội dung hiện trên web</legend>
        <div className="grid min-w-0 gap-4">
          <div className="grid gap-3 md:grid-cols-[1fr_1.6fr]">
            <label className={labelClass}>
              Tên dự án
              <input className={inputClass} maxLength={200} value={values.title} aria-invalid={!!fields.title} onChange={(event) => update({ title: event.target.value })} />
              <FieldError messages={fields.title} />
            </label>
            <label className={labelClass}>
              Một câu cho thẻ dự án
              <input className={inputClass} maxLength={200} value={values.summary} aria-invalid={!!fields.summary} onChange={(event) => update({ summary: event.target.value })} />
              <FieldError messages={fields.summary} />
            </label>
          </div>
          <label className={labelClass}>
            <span>
              Dự án giải quyết vấn đề gì
              <span className="block text-[14.5px] font-normal text-muted">Viết vài câu như đang kể cho một bạn mới</span>
            </span>
            <textarea className={`${inputClass} min-h-[104px]`} rows={4} maxLength={3000} value={values.problem} aria-invalid={!!fields.problem} onChange={(event) => update({ problem: event.target.value })} />
            <FieldError messages={fields.problem} />
          </label>

          <div role="group" aria-label="Dự án có gì">
            <p className={`mb-1.5 ${headingClass}`}>Dự án có gì</p>
            <ul className="grid gap-[7px]">
              {features.map((row, index) => (
                <li key={row.id} className="flex items-start gap-1.5">
                  <SortHandle label={`Dời mục ${index + 1}`} onMove={(by) => setFeatures((rows) => moveItem(rows, row.id, by))} />
                  <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-2">
                    <input aria-label={`Tên mục ${index + 1}`} placeholder="Tên mục" className={`${inputClass} !font-bold`} maxLength={80} value={row.title} aria-invalid={!row.title.trim() && !!row.text.trim()} onChange={(event) => updateFeature(row.id, { title: event.target.value })} />
                    <input aria-label={`Mô tả mục ${index + 1}`} placeholder="Mục này giúp được gì" className={inputClass} maxLength={200} value={row.text} onChange={(event) => updateFeature(row.id, { text: event.target.value })} />
                  </div>
                  <button type="button" aria-label={`Bỏ mục ${row.title || index + 1}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink" onClick={() => setFeatures((rows) => rows.filter((other) => other.id !== row.id))}>
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
            <FieldError messages={fields.features} />
            {features.length < MAX_FEATURES && (
              <Button type="button" variant="text" className="mt-1.5" onClick={() => setFeatures((rows) => [...rows, { id: crypto.randomUUID(), title: '', text: '' }])}>
                <Icon name="add" className="text-[20px]" />
                Thêm mục
              </Button>
            )}
          </div>

          <Technologies items={values.technologies} onChange={(technologies) => update({ technologies })} errors={fields.technologies} />

          <div className="grid gap-3 md:grid-cols-2">
            <label className={labelClass}>
              <span>Link dùng thử {optional}</span>
              <input type="url" inputMode="url" className={inputClass} value={values.projectUrl ?? ''} aria-invalid={!!fields.projectUrl} onChange={(event) => update({ projectUrl: event.target.value })} />
              <FieldError messages={fields.projectUrl} />
            </label>
            <label className={labelClass}>
              <span>Link mã nguồn {optional}</span>
              <input type="url" inputMode="url" className={inputClass} placeholder="Dán link nếu muốn công khai mã nguồn" value={values.sourceUrl ?? ''} aria-invalid={!!fields.sourceUrl} onChange={(event) => update({ sourceUrl: event.target.value })} />
              <FieldError messages={fields.sourceUrl} />
            </label>
          </div>
        </div>

        <aside aria-label="Ảnh, tình trạng và nhóm" className="grid min-w-0 gap-4">
          <section>
            <h2 className={`mb-1.5 ${headingClass}`}>Ảnh dự án</h2>
            {image && (
              <>
                <img {...uploadedImage(image, '360px')} alt="Ảnh dự án" width={330} height={170} className="h-[170px] w-full rounded-xl bg-soft object-cover object-top" />
                <div className="my-2 flex gap-2">
                  <Button type="button" variant="outline" aria-expanded={changingImage} onClick={() => setChangingImage(!changingImage)}>
                    <Icon name="image" className="text-[20px]" />
                    Đổi ảnh
                  </Button>
                  <Button type="button" variant="text" onClick={() => update({ thumbnailUrl: null })}>
                    Bỏ ảnh
                  </Button>
                </div>
              </>
            )}
            {(!image || changingImage) && (
              <FileUpload
                key={image ? 'change' : 'first'}
                purpose="CONTENT_IMAGE"
                disabled={locked}
                crop={{ card: { label: 'Trên thẻ dự án', title: values.title || 'Dự án chưa đặt tên', note: STAGES[values.stage].label }, link: { title: values.title || 'Dự án chưa đặt tên', note: values.summary } }}
                onUploaded={(thumbnailUrl) => {
                  update({ thumbnailUrl })
                  setChangingImage(false)
                }}
              />
            )}
            <FieldError messages={fields.thumbnailUrl} />
          </section>

          <div role="group" aria-label="Tình trạng">
            <p className={`mb-1.5 ${headingClass}`}>Tình trạng</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(STAGES) as ProjectStage[]).map((stage) => (
                <button key={stage} type="button" aria-pressed={values.stage === stage} className={pillClass(values.stage === stage)} onClick={() => update({ stage })}>
                  {STAGES[stage].label}
                </button>
              ))}
            </div>
            <input
              aria-label="Ghi thêm về tình trạng"
              placeholder="Ghi thêm, ví dụ: Mở cửa tháng 1/2027"
              className={`${inputClass} mt-2`}
              maxLength={120}
              value={values.stageNote ?? ''}
              onChange={(event) => update({ stageNote: event.target.value })}
            />
          </div>

          <section className="rounded-xl bg-soft px-3.5 py-3">
            <h2 className="font-extrabold">Nhóm thực hiện</h2>
            <p className="mb-1.5 mt-0.5 text-[14.5px] text-muted">
              Danh sách tên được lấy từ tab Nội bộ.{' '}
              {people.length > 0 && (named === people.length ? `Web hiện tên cả ${people.length} bạn.` : `Web đang hiện tên ${named} bạn, còn ${people.length - named} bạn không muốn hiển thị.`)}
            </p>
            {project ? (
              <Link to={internalTo} className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2 hover:text-apc-blue-deep">
                Mở tab Nội bộ
              </Link>
            ) : (
              <p className="text-[14.5px] text-muted">Bạn đặt tên dự án xong là khai được nhóm.</p>
            )}
          </section>

          <div className="rounded-xl bg-soft px-3.5 py-1">
            <Switch label="Hiện trên web" checked={project?.status === 'PUBLISHED'} disabled={busy || !project?.canPublish || (!live && !!missing)} onChange={(shown) => void toggle(shown)} />
            {project && !project.canPublish && project.status === 'DRAFT' && <p className="pb-2 text-[14.5px] text-muted">Bạn soạn xong thì nhắn Ban Chủ nhiệm đưa lên web nhé.</p>}
          </div>
        </aside>
      </fieldset>
    </>
  )
}

/** Các thẻ công nghệ; gõ dấu phẩy hoặc Enter là thêm. */
function Technologies({ items, onChange, errors }: { items: string[]; onChange: (items: string[]) => void; errors: string[] | undefined }) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const button = useRef<HTMLButtonElement>(null)

  function commit(value: string, done: boolean) {
    onChange(addTechnologies(items, value))
    setText('')
    if (done) setAdding(false)
  }

  return (
    <div role="group" aria-label="Công nghệ">
      <p className={`mb-1.5 ${headingClass}`}>Công nghệ</p>
      <div className="flex flex-wrap items-center gap-[7px]">
        {items.map((item) => (
          <span key={item} className="inline-flex min-h-11 items-center rounded-full bg-soft pl-3.5 font-extrabold">
            {item}
            <button
              type="button"
              aria-label={`Bỏ ${item}`}
              className="grid h-11 w-10 place-items-center rounded-full text-muted hover:text-ink"
              onClick={() => {
                onChange(items.filter((other) => other !== item))
                button.current?.focus()
              }}
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          </span>
        ))}
        {adding && (
          <input
            autoFocus
            aria-label="Thêm công nghệ"
            placeholder="Ví dụ: React, Docker"
            className={`${inputClass} !w-[200px]`}
            maxLength={200}
            value={text}
            onChange={(event) => (event.target.value.includes(',') ? commit(event.target.value, false) : setText(event.target.value))}
            onBlur={() => commit(text, true)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              commit(text, false)
            }}
          />
        )}
        {!adding && (
          <button ref={button} type="button" className={buttonClass('text')} onClick={() => setAdding(true)}>
            <Icon name="add" className="text-[20px]" />
            Thêm
          </button>
        )}
      </div>
      <FieldError messages={errors} />
    </div>
  )
}
