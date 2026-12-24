import { type FormEvent, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { LinkIcon, PersonalLinks } from '../../../components/PersonalLinks'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { StickyAction } from '../../../components/StickyAction'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { MyProfileReloadContext } from '../../../layouts/myProfile'
import { api } from '../../../lib/api'
import { AVATAR_CROP } from '../../../lib/avatarCrop'
import { linkKind, toLink } from '../../../lib/personalLink'
import { TAG_BLUE } from '../members/MemberBits'
import { type DirectoryFilters, memberLine, phoneText } from '../members/types'
import { CorrectionDialog } from './CorrectionDialog'
import { linkText, type ProfileData, splitList } from './types'

const PROFILE = '/portal/profile'
const TAGLINE_MAX = 100
const MAX_LINKS = 5
const BAD_LINK = 'Link chưa đúng, bạn thử lại dạng github.com/ten-cua-ban nhé.'
/** Gợi ý thêm khi danh bạ còn ít kỹ năng. */
const COMMON_SKILLS = ['Thiết kế', 'Lập trình', 'Viết nội dung', 'Dựng video', 'Chụp ảnh', 'Tổ chức']

const TEXT_FIELDS = ['tagline', 'bio', 'faculty', 'major', 'className', 'phoneNumber', 'contactEmail'] as const
type TextField = (typeof TEXT_FIELDS)[number]
type Form = Record<TextField, string> & { showZalo: boolean; skills: string[]; links: string[]; interestAreas: string }

/** Giá trị đang lưu, viết lại theo cách ô nhập hiện ra. */
function savedForm(profile: ProfileData): Form {
  const text = Object.fromEntries(TEXT_FIELDS.map((field) => [field, profile[field] ?? ''])) as Record<TextField, string>
  return {
    ...text,
    phoneNumber: phoneText(text.phoneNumber),
    showZalo: profile.showZalo,
    skills: profile.skills,
    links: profile.links,
    interestAreas: profile.interestAreas.join(', '),
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const hasItem = (list: readonly string[], item: string) => list.some((entry) => entry.toLowerCase() === item.toLowerCase())

/** Sửa hồ sơ (PAGE-MEM-23): phần mình tự sửa được; tên, MSSV thì gửi yêu cầu (MEM-02). */
export function ProfileEditPage() {
  const profile = useApi<ProfileData>('/portal/me/profile')
  return (
    <main>
      <Link to={PROFILE} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue max-lg:hidden">
        <Icon name="arrow_back" className="text-[21px]" />
        Hồ sơ của tôi
      </Link>
      <div className="flex items-center max-lg:-mx-4 max-lg:mb-3 max-lg:gap-1.5 max-lg:border-b max-lg:border-[#D5DDE8] max-lg:px-2.5 max-lg:py-1.5 lg:mb-[18px] lg:mt-0.5">
        <Link to={PROFILE} aria-label="Quay lại Hồ sơ của tôi" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-soft lg:hidden">
          <Icon name="arrow_back" className="text-[24px]" />
        </Link>
        <h1 className="font-display text-[46px] font-extrabold leading-[1.05] max-lg:text-[22px] max-lg:font-bold">Sửa hồ sơ</h1>
      </div>
      <AsyncState loading={profile.loading} error={profile.error} empty={!profile.data} onRetry={profile.reload}>
        {profile.data && <Editor profile={profile.data} onReload={profile.reload} />}
      </AsyncState>
    </main>
  )
}

function Editor({ profile, onReload }: { profile: ProfileData; onReload: () => void }) {
  const alumni = useAuth().user?.alumni
  // Chỉ giữ phần đã sửa, phủ lên bản đang lưu: tải lại bản mới nhất vẫn còn chữ đang gõ, và chỉ gửi những ô có đổi.
  const saved = savedForm(profile)
  // Link điền từ trước chưa hiện cho ai: đặt sẵn vào danh sách, bạn ấy bấm Lưu thì mới hiện.
  const [oldLink] = useState(() => (profile.linkUrl ? [profile.linkUrl] : null))
  const [edits, setEdits] = useState<Partial<Form>>(oldLink ? { links: oldLink } : {})
  const form: Form = { ...saved, ...edits }
  const [photo, setPhoto] = useState<{ id: string | null; preview: string | null; cutout?: boolean | undefined } | null>(null)
  const [draftSkill, setDraftSkill] = useState('')
  const [draftLink, setDraftLink] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [asking, setAsking] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()
  const navigate = useNavigate()
  const reloadFrame = useContext(MyProfileReloadContext)

  const changed = (Object.keys(edits) as (keyof Form)[]).filter((field) => !same(edits[field], saved[field]))
  const dirty = changed.some((name) => name !== 'links' || !same(edits.links, oldLink)) || photo !== null || draftSkill.trim() !== '' || draftLink.trim() !== ''
  useUnsaved(dirty && !saving)
  useEffect(() => () => {
    if (photo?.preview) URL.revokeObjectURL(photo.preview)
  }, [photo])

  const set = (patch: Partial<Form>) => setEdits((current) => ({ ...current, ...patch }))
  const field = (name: TextField | 'interestAreas') => ({
    id: `profile-${name}`,
    name,
    value: form[name],
    'aria-invalid': !!errors.fields[name],
    'aria-describedby': errorId(name),
    className: inputClass,
    onChange: (event: { target: { value: string } }) => set({ [name]: event.target.value }),
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || uploading) return
    // Kỹ năng vừa gõ mà chưa bấm Thêm vẫn được tính.
    const skills = [...form.skills, ...splitList(draftSkill).filter((item) => !hasItem(form.skills, item))]
    // Link vừa dán mà chưa bấm Thêm cũng vậy.
    const lastLink = draftLink.trim() && toLink(draftLink)
    if (lastLink === null) return errors.reject({ links: [BAD_LINK] })
    const links = lastLink && !form.links.includes(lastLink) ? [...form.links, lastLink] : form.links
    const body: Record<string, unknown> = {}
    for (const name of changed) body[name] = name === 'interestAreas' ? splitList(form.interestAreas) : form[name]
    if (!same(skills, saved.skills)) body.skills = skills
    if (!same(links, saved.links)) body.links = links
    if (photo) Object.assign(body, { avatarFileId: photo.id, avatarCutout: photo.cutout })
    if (Object.keys(body).length === 0) return navigate(PROFILE)
    setSaving(true)
    try {
      await api('/portal/me/profile', { method: 'PATCH', body: { ...body, updatedAt: profile.updatedAt } })
      if (photo) reloadFrame()
      navigate(PROFILE)
      toast('Đã lưu hồ sơ của bạn')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được hồ sơ, bạn thử lại nhé.')
      setSaving(false)
    }
  }

  const hasPhoto = photo ? photo.id !== null : profile.avatarUrl !== null
  const avatar = (size: number, className = '') =>
    photo?.preview ? (
      <img src={photo.preview} alt="" className={`shrink-0 rounded-full bg-soft object-cover ${className}`} style={{ width: size, height: size }} />
    ) : (
      <PersonAvatar key={profile.avatarUrl} name={profile.fullName} src={photo ? null : profile.avatarUrl} size={size} className={className} />
    )
  const initial = profile.fullName.trim().split(/\s+/).at(-1)?.charAt(0).toUpperCase()

  return (
    <>
      <form {...errors.form} onSubmit={submit} noValidate className="flex items-start gap-[34px] max-lg:flex-col max-lg:gap-6">
        <div className="grid w-full min-w-0 flex-1 gap-9 max-sm:gap-8">
          {errors.message && (
            <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center justify-between gap-2">
              <p>{errors.message}</p>
              {errors.stale && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    errors.reset()
                    onReload()
                  }}
                >
                  Tải bản mới nhất
                </Button>
              )}
            </div>
          )}

          <Group
            tone="bg-apc-blue-pale"
            icon="public"
            title="Khách vào web cũng thấy"
            note={
              <>
                Các mục này lên trang Gương mặt khi bạn chọn hiện cả hồ sơ ở{' '}
                <Link to="/portal/privacy" className="tap font-extrabold text-[#0B4A94] underline">
                  Quyền riêng tư
                </Link>
                . {alumni ? '' : 'Bạn chưa chọn thì chỉ người trong CLB thấy. '}Ảnh bìa cũng vậy, bạn đổi ở trang Hồ sơ của tôi.
              </>
            }
          >
            <section className="grid gap-2">
              <h3 className="font-extrabold">Ảnh của bạn</h3>
              <div className="flex items-center gap-4 max-sm:flex-wrap max-sm:gap-x-3.5 max-sm:gap-y-2.5">
                {avatar(96, 'max-sm:!h-[84px] max-sm:!w-[84px] max-sm:!text-[35px]')}
                <div className="contents min-w-0 gap-1.5 sm:grid">
                  <div className="flex items-start gap-2 max-sm:flex-col max-sm:gap-1">
                    <FileUpload compact purpose="AVATAR" label="Tải ảnh lên" crop={{ ...AVATAR_CROP, cutout: photo?.cutout ?? profile.avatarCutout }} current={photo ? photo.preview : profile.avatarUrl} disabled={saving} onBusy={setUploading} onUploaded={(id, file, cutout) => setPhoto({ id, preview: URL.createObjectURL(file), cutout })} />
                    {hasPhoto && (
                      <Button type="button" variant="text" disabled={saving} onClick={() => setPhoto(profile.avatarUrl ? { id: null, preview: null } : null)}>
                        Bỏ ảnh
                      </Button>
                    )}
                  </div>
                  <p className="max-w-[330px] text-[14.5px] text-muted max-sm:max-w-none">
                    Chọn ảnh xong, bạn kéo và phóng ảnh cho vừa khung tròn.{' '}
                    {hasPhoto ? 'Nếu bạn bỏ ảnh' : 'Khi bạn chưa có ảnh'}, hồ sơ sẽ hiện chữ {initial}.
                  </p>
                </div>
              </div>
              <FieldError messages={errors.fields.avatarFileId} />
            </section>

            <Field name="tagline" label="Một câu về bạn" errors={errors.fields.tagline}>
              <div className="relative">
                <textarea {...field('tagline')} rows={3} maxLength={TAGLINE_MAX} aria-describedby={`tagline-count ${errorId('tagline')}`} className={`${inputClass} !block !min-h-[104px] resize-none !pb-8`} />
                <span id="tagline-count" className="pointer-events-none absolute bottom-2.5 right-3 text-[14.5px] font-bold text-muted">
                  {form.tagline.length}/{TAGLINE_MAX}
                </span>
              </div>
            </Field>

            <Skills
              initial={saved.skills}
              chosen={form.skills}
              draft={draftSkill}
              invalid={!!errors.fields.skills}
              onDraft={setDraftSkill}
              onChange={(skills) => {
                set({ skills })
                errors.edited('skills')
              }}
            >
              <FieldError messages={errors.fields.skills} />
            </Skills>

            <Links
              items={form.links}
              draft={draftLink}
              errors={errors.fields.links}
              onDraft={(text) => {
                setDraftLink(text)
                errors.edited('links')
              }}
              onChange={(links) => {
                set({ links })
                errors.edited('links')
              }}
              onBad={() => errors.reject({ links: [BAD_LINK] })}
            />

            <Field name="major" label="Ngành" errors={errors.fields.major}>
              <input {...field('major')} maxLength={120} />
            </Field>
          </Group>

          <Group
            tone="bg-apc-gold-pale"
            icon={alumni ? 'lock' : 'groups'}
            title={alumni ? 'Chỉ Ban Chủ nhiệm thấy' : 'Người trong CLB thấy'}
            note={alumni ? 'Tụi mình dùng để giữ liên lạc với bạn.' : 'Các mục này nằm trong danh bạ thành viên, không lên trang Gương mặt.'}
          >
            <div className="grid items-start gap-x-3 gap-y-5 sm:grid-cols-2">
              <Field name="className" label="Lớp" errors={errors.fields.className}>
                <input {...field('className')} maxLength={30} />
              </Field>
              <Field name="phoneNumber" label="Số Zalo" errors={errors.fields.phoneNumber}>
                <input {...field('phoneNumber')} type="tel" inputMode="tel" autoComplete="tel" maxLength={30} />
              </Field>
            </div>

            {!alumni && (
              <Switch
                label="Chia sẻ số Zalo với cả CLB"
                note="Nếu bạn tắt mục này, chỉ Ban Chủ nhiệm và trưởng ban của bạn mới thấy số."
                checked={form.showZalo}
                onChange={(showZalo) => {
                  set({ showZalo })
                  errors.edited('phoneNumber')
                }}
              />
            )}
          </Group>

          <Group tone="bg-soft" icon="lock" title="Không hiện cho mọi người" note={alumni ? 'Khoa, email và lĩnh vực quan tâm thì Ban Chủ nhiệm xem được.' : 'Khoa, email và lĩnh vực quan tâm thì Ban Chủ nhiệm và trưởng ban của bạn xem được.'}>
            <Field name="faculty" label="Khoa" errors={errors.fields.faculty}>
              <input {...field('faculty')} maxLength={120} />
            </Field>

            <Field name="bio" label="Kể thêm về bạn" optional note={ONLY_YOU} errors={errors.fields.bio}>
              <textarea {...field('bio')} rows={3} maxLength={1000} className={`${inputClass} !block !min-h-[104px]`} />
            </Field>

            <Extra open={!!errors.fields.contactEmail || !!errors.fields.interestAreas}>
              <Field name="contactEmail" label="Email liên hệ" optional errors={errors.fields.contactEmail}>
                <input {...field('contactEmail')} type="email" autoComplete="email" maxLength={254} />
              </Field>
              <Field name="interestAreas" label="Lĩnh vực quan tâm" optional note="Cách nhau bằng dấu phẩy, ví dụ: Làm web, Trí tuệ nhân tạo." errors={errors.fields.interestAreas}>
                <input {...field('interestAreas')} />
              </Field>
            </Extra>
          </Group>

          <p className="flex items-center gap-2 text-[15px] text-muted">
            <Icon name="lock" className="text-[20px]" />
            <span>
              Bạn không tự sửa tên và MSSV được, hãy gửi yêu cầu để tụi mình sửa giúp nhé.{' '}
              <button type="button" className="tap font-extrabold text-apc-blue underline" onClick={() => setAsking(true)}>
                Yêu cầu sửa tên, MSSV
              </button>
            </span>
          </p>
        </div>

        <aside className="w-full shrink-0 lg:sticky lg:top-24 lg:w-[340px]">
          <div className="mb-4 max-lg:hidden">
            <h2 className="mb-3.5 flex items-center gap-2 font-extrabold">
              <Icon name="visibility" className="text-[21px] text-apc-blue" />
              Mọi người thấy bạn thế này
            </h2>
            <div className="grid justify-items-center rounded-[18px] bg-soft p-4 text-center">
              {avatar(92)}
              <p className="mt-2.5 font-display text-[20px] font-bold leading-tight [overflow-wrap:anywhere]">{profile.fullName}</p>
              <p className="text-[15px] text-muted">{memberLine(profile)}</p>
              {form.tagline.trim() && <p className="mt-2 max-w-full [overflow-wrap:anywhere]">{form.tagline}</p>}
              {form.skills.length > 0 && (
                <ul className="mt-2 flex max-w-full flex-wrap justify-center gap-[5px]">
                  {form.skills.map((item) => (
                    <li key={item} className={TAG_BLUE}>
                      {item}
                    </li>
                  ))}
                </ul>
              )}
              <PersonalLinks links={form.links} pill="bg-paper text-ink hover:text-ink" className="mt-2.5 justify-center" />
            </div>
          </div>
          <div className="max-sm:[&>.sticky-action]:flex-row-reverse lg:[&>.sticky-action]:flex-col lg:[&>.sticky-action]:gap-3.5">
            <StickyAction>
              <Button type="submit" disabled={saving || uploading} className="!min-h-[50px] !rounded-xl !text-[17px] !shadow-[0_4px_0_#9A2A16] max-sm:!flex-[2] sm:max-lg:flex-1">
                {saving ? 'Đang lưu' : uploading ? 'Đang tải ảnh lên' : 'Lưu'}
              </Button>
              <Link to={PROFILE} className={buttonClass('outline', 'max-sm:!min-h-[50px]')}>
                Quay lại
              </Link>
            </StickyAction>
          </div>
        </aside>
      </form>
      {asking && <CorrectionDialog onClose={() => setAsking(false)} />}
    </>
  )
}

const errorId = (name: string) => `profile-${name}-error`
const H2 = 'font-display text-[21px] font-bold leading-[1.12]'
const ONLY_YOU = 'Hiện chỉ có bạn thấy phần này.'

/** Một nhóm ô có cùng người xem; đầu nhóm nói rõ ai thấy. */
function Group({ tone, icon, title, note, children }: { tone: string; icon: string; title: string; note: ReactNode; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-5">
      <div className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${tone}`}>
        <Icon name={icon} className="mt-0.5 text-[26px]" />
        <div className="min-w-0">
          <h2 className={H2}>{title}</h2>
          <p className="mt-0.5 text-[15px] leading-snug">{note}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function Field({ name, label, optional = false, note, errors, className = '', children }: { name: string; label: ReactNode; optional?: boolean; note?: string; errors?: string[] | undefined; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={`profile-${name}`} className="mb-[5px] block font-extrabold">
        {label} {optional && <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>}
      </label>
      {note && <p className="mb-1.5 text-[14.5px] text-muted">{note}</p>}
      {children}
      <div id={errorId(name)}>
        <FieldError messages={errors} />
      </div>
    </div>
  )
}

/** Phần ít dùng, gập lại; có lỗi bên trong thì tự mở để thấy ô sai. */
function Extra({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(false)
  return (
    <details className="group" open={shown || open} onToggle={(event) => setShown(event.currentTarget.open)}>
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 font-extrabold text-apc-blue [&::-webkit-details-marker]:hidden">
        Email liên hệ và lĩnh vực quan tâm
        <Icon name="expand_more" className="text-[22px] transition-[rotate] group-open:rotate-180" />
      </summary>
      <div className="mt-2 grid gap-5">{children}</div>
    </details>
  )
}

type LinksProps = {
  items: readonly string[]
  draft: string
  errors?: string[] | undefined
  onDraft: (text: string) => void
  onChange: (links: string[]) => void
  onBad: () => void
}

/** Dán link nào thì nhận ra ngay là trang gì và thêm luôn vào danh sách. */
function Links({ items, draft, errors, onDraft, onChange, onBad }: LinksProps) {
  const input = useRef<HTMLInputElement>(null)
  const [said, setSaid] = useState('')
  const guess = toLink(draft)
  const full = items.length >= MAX_LINKS

  function add(link: string | null) {
    if (!link) return onBad()
    if (!items.includes(link)) onChange([...items, link])
    setSaid(`Đã thêm ${linkKind(link).label}`)
    onDraft('')
  }

  return (
    <div className="grid gap-2">
      <label htmlFor="profile-links" className="font-extrabold">
        Link của bạn <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
      </label>
      <p id="profile-links-note" className="-mt-1 text-[14.5px] text-muted">
        Bạn dán link GitHub, LinkedIn, Facebook hay trang riêng, tụi mình tự nhận ra đó là trang nào. Thêm được tối đa {MAX_LINKS} link.
      </p>
      {items.length > 0 && (
        <ul className="grid gap-2">
          {items.map((url) => (
            <li key={url} className="flex min-h-[54px] items-center gap-3 rounded-xl bg-soft py-1 pl-3.5 pr-1">
              <LinkIcon url={url} className="text-[22px] text-apc-blue" />
              <span className="min-w-0 flex-1">
                <b className="block truncate font-extrabold leading-snug">{linkKind(url).label}</b>
                {linkText(url) !== linkKind(url).label && <span className="block truncate text-[14.5px] leading-snug text-muted">{linkText(url)}</span>}
              </span>
              <button
                type="button"
                aria-label={`Bỏ link ${linkText(url)}`}
                onClick={() => {
                  onChange(items.filter((item) => item !== url))
                  setSaid(`Đã bỏ ${linkKind(url).label}`)
                  input.current?.focus()
                }}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-[#dde4ee]"
              >
                <Icon name="close" className="text-[21px]" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-apc-blue">{guess ? <LinkIcon url={guess} className="text-[20px]" /> : <Icon name="link" className="text-[21px]" />}</span>
          <input
            ref={input}
            id="profile-links"
            name="links"
            value={draft}
            readOnly={full}
            inputMode="url"
            autoComplete="url"
            autoCapitalize="off"
            maxLength={300}
            placeholder={full ? `Đã đủ ${MAX_LINKS} link` : 'Dán link vào đây'}
            aria-invalid={!!errors}
            aria-describedby="profile-links-note profile-links-error"
            className={`${inputClass} !pl-11`}
            onChange={(event) => onDraft(event.target.value)}
            onPaste={(event) => {
              const link = full || draft.trim() ? null : toLink(event.clipboardData.getData('text'))
              if (!link) return
              event.preventDefault()
              add(link)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing || !draft.trim()) return
              event.preventDefault() // Enter là thêm link, không gửi cả form
              add(guess)
            }}
          />
        </div>
        <Button type="button" variant="outline" disabled={full || !draft.trim()} onClick={() => add(guess)}>
          Thêm
        </Button>
      </div>
      <div id="profile-links-error">
        <FieldError messages={errors} />
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  )
}

type SkillsProps = {
  /** kỹ năng đang lưu, luôn đứng đầu hàng kể cả khi vừa bỏ chọn */
  initial: readonly string[]
  chosen: readonly string[]
  draft: string
  invalid: boolean
  onDraft: (text: string) => void
  onChange: (skills: string[]) => void
  children: ReactNode
}

function Skills({ initial, chosen, draft, invalid, onDraft, onChange, children }: SkillsProps) {
  // Gợi ý lấy từ danh bạ, cựu thành viên không còn vào danh bạ.
  const alumni = useAuth().user?.alumni
  const popular = useApi<DirectoryFilters>(alumni ? null : '/portal/members/skills').data?.items.map((item) => item.name) ?? []
  const [added, setAdded] = useState<string[]>([])
  const [typing, setTyping] = useState(false)
  // Đã có "Thiết kế đồ họa" thì thôi gợi ý "Thiết kế".
  const known = [...initial, ...popular]
  const common = COMMON_SKILLS.filter((item) => !known.some((entry) => entry.toLowerCase().startsWith(`${item.toLowerCase()} `)))
  const options: string[] = []
  for (const item of [...known, ...common, ...added, ...chosen]) if (!hasItem(options, item)) options.push(item)

  const toggle = (item: string) => onChange(hasItem(chosen, item) ? chosen.filter((entry) => entry.toLowerCase() !== item.toLowerCase()) : [...chosen, item])
  function add() {
    const fresh = splitList(draft).filter((item) => !hasItem(chosen, item))
    setAdded((current) => [...current, ...fresh])
    onChange([...chosen, ...fresh])
    onDraft('')
  }

  return (
    <section className="grid gap-2">
      <h3 className="font-extrabold">Kỹ năng</h3>
      <p className="-mt-1 text-muted max-sm:sr-only">Bạn chọn bao nhiêu kỹ năng cũng được để mọi người trong CLB dễ tìm thấy bạn hơn.</p>
      <div role="group" aria-label="Kỹ năng của bạn" className="flex flex-wrap gap-[7px]">
        {options.map((item) => {
          const active = hasItem(chosen, item)
          return (
            <button key={item} type="button" aria-pressed={active} aria-invalid={invalid && active} onClick={() => toggle(item)} className={`${pillClass(active)} max-w-full`}>
              {active && <Icon name="check" className="text-[19px]" />}
              <span className="overflow-hidden text-ellipsis">{item}</span>
            </button>
          )
        })}
        {!typing && (
          <button type="button" onClick={() => setTyping(true)} className="pill inline-flex items-center font-extrabold text-apc-blue shadow-[inset_0_0_0_1.5px_#9FB0C6] hover:bg-soft">
            <Icon name="add" className="text-[19px]" />
            Khác
          </button>
        )}
      </div>
      {typing && (
        <div className="flex max-w-[460px] gap-2">
          <input
            autoFocus
            aria-label="Kỹ năng khác"
            placeholder="Ví dụ: Viết kịch bản"
            maxLength={50}
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault() // Enter là thêm kỹ năng, không gửi cả form
              add()
            }}
            className={inputClass}
          />
          <Button type="button" variant="outline" disabled={!draft.trim()} onClick={add}>
            Thêm
          </Button>
        </div>
      )}
      {children}
    </section>
  )
}
