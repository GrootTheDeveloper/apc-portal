import { type ChangeEvent, type FormEvent, useContext, useEffect, useRef, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { MyProfileContext, myTitle } from '../../../layouts/myProfile'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { departmentLabel } from './text'
import type { FeedPost } from './types'

const POST_MAX = 2000

type Audience = { departmentId: string | null; name: string; readers: number }

/** Hộp viết bài mới (`departmentId`: chọn sẵn ban đó), hoặc sửa bài khi có `post` (sửa thì không đổi được nơi nhận). Ảnh tải lên trước, bài gửi kèm mã tệp. */
export function PostDialog({ post, departmentId, onClose, onSaved }: { post?: FeedPost; departmentId?: string; onClose: () => void; onSaved: () => void }) {
  return (
    <AdminModal narrow title={post ? 'Sửa bài' : 'Bài mới'} onClose={onClose}>
      <PostForm post={post} departmentId={departmentId} onSaved={onSaved} />
    </AdminModal>
  )
}

function PostForm({ post, departmentId, onSaved }: { post: FeedPost | undefined; departmentId: string | undefined; onSaved: () => void }) {
  const { user } = useAuth()
  const profile = useContext(MyProfileContext)
  const board = hasRole(user, 'BOARD')
  const audiences = useApi<{ items: Audience[] }>(post ? null : '/portal/feed/audiences')
  const options = audiences.data?.items ?? []
  const [chosen, setChosen] = useState<string | null | undefined>(departmentId)
  // Mặc định là lựa chọn đầu tiên: Cả CLB với Ban Chủ nhiệm, ban mình với trưởng ban.
  const target = options.find((option) => option.departmentId === chosen) ?? options[0]
  const [body, setBody] = useState(post?.body ?? '')
  /** undefined: chưa đụng tới ảnh; null: đã bỏ ảnh */
  const [image, setImage] = useState<{ id: string; preview: string } | null | undefined>(undefined)
  const [pinned, setPinned] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const errors = useFormErrors()
  const preview = image === undefined ? post?.imageUrl : image?.preview
  useUnsaved(!pending && (body !== (post?.body ?? '') || image !== undefined || pinned))

  // Ô nhập tự cao lên theo nội dung.
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [body])
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.preview)
    },
    [image],
  )

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    errors.reset()
    setUploading(true)
    try {
      const form = new FormData()
      form.append('purpose', 'FEED_IMAGE') // purpose phải đứng trước file (server đọc tuần tự)
      form.append('file', file)
      const { id } = await api<{ id: string }>('/portal/files', { body: form })
      setImage({ id, preview: URL.createObjectURL(file) })
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa tải được ảnh này lên. Bạn thử lại giúp nhé.')
    } finally {
      setUploading(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || uploading) return
    if (body.trim() === '') return errors.reject({ body: ['Bạn viết nội dung bài giúp tụi mình nhé.'] })
    if (!post && !target) return
    setPending(true)
    errors.reset()
    const imageField = image === undefined ? {} : { imageFileId: image?.id ?? null }
    try {
      if (post) await api(`/portal/feed/${post.id}`, { method: 'PATCH', body: { body, ...imageField } })
      else {
        const scope = target!.departmentId === null ? { audience: 'ALL' } : { audience: 'DEPARTMENT', departmentId: target!.departmentId }
        await api('/portal/feed', { body: { ...scope, body, ...(image ? { imageFileId: image.id } : {}), ...(pinned ? { pinned } : {}) } })
      }
      onSaved()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  const readers =
    target &&
    (target.readers === 0
      ? 'Chưa có bạn nào khác ở đây, bài sẽ chờ các bạn vào sau.'
      : target.departmentId === null
        ? `${target.readers} bạn trong CLB sẽ thấy bài viết này.`
        : `Chỉ ${target.readers} bạn trong ban sẽ thấy bài viết này.`)

  return (
    <form {...errors.form} onSubmit={submit} noValidate className="grid content-start gap-3 sm:px-3">
      <div className="flex items-center gap-2.5">
        <PersonAvatar key={profile?.avatarUrl} name={user?.fullName ?? '?'} src={profile?.avatarUrl} size={46} />
        <p className="leading-snug">
          <b className="block font-extrabold">{user?.fullName}</b>
          <span className="text-[14.5px] text-muted">{myTitle(user, profile)}</span>
        </p>
      </div>

      {post ? (
        <p className="text-[15px] text-muted">Bài đang gửi tới {post.department ? departmentLabel(post.department.name) : 'cả CLB'}.</p>
      ) : (
        <div role="group" aria-label="Gửi tới">
          <p aria-hidden className="mb-1.5 font-extrabold">
            Gửi tới
          </p>
          {audiences.error ? (
            <p role="alert" className="font-bold text-apc-red-deep">
              {audiences.error.message}{' '}
              <button type="button" className="min-h-11 text-apc-blue underline" onClick={audiences.reload}>
                Thử lại
              </button>
            </p>
          ) : (
            <div className="flex min-h-11 flex-wrap gap-2">
              {options.map((option) => (
                <button
                  key={option.departmentId}
                  type="button"
                  aria-pressed={option === target}
                  onClick={() => setChosen(option.departmentId)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[15.5px] font-extrabold ${option === target ? 'bg-ink text-paper' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`}
                >
                  <Icon name={option.departmentId === null ? 'public' : 'groups'} className="text-[20px]" />
                  {option.departmentId === null ? option.name : departmentLabel(option.name)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-1">
        <textarea
          ref={area}
          name="body"
          rows={3}
          aria-label="Nội dung bài"
          aria-invalid={!!errors.fields.body}
          className={`${inputClass} block resize-none overflow-hidden !py-3 leading-6`}
          placeholder="Có gì hay kể cả nhà nghe?"
          maxLength={POST_MAX}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <FieldError messages={errors.fields.body} />
        {body.length > POST_MAX - 200 && <p className="text-right text-[14.5px] text-muted">Còn {POST_MAX - body.length} ký tự</p>}
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
        {preview && (
          <div className="relative w-full sm:w-auto">
            <img src={preview} alt="Ảnh sẽ đăng" className="h-[170px] w-full rounded-xl object-cover sm:h-[84px] sm:w-[150px]" />
            <button
              type="button"
              aria-label="Bỏ ảnh"
              className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-ink text-paper sm:right-1 sm:top-1 sm:h-8 sm:w-8"
              onClick={() => setImage(null)}
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>
        )}
        <label
          className={`inline-flex min-h-11 items-center gap-2 rounded-[9px] px-4 text-[15.5px] font-extrabold shadow-[inset_0_0_0_1.5px_#9FB0C6] focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-apc-blue hover:bg-soft ${uploading ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}
        >
          <Icon name="image" className="text-[20px]" />
          {uploading ? 'Đang tải ảnh…' : preview ? 'Đổi ảnh' : 'Thêm ảnh'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" disabled={uploading || pending} onChange={pick} />
        </label>
        {/* Chỉ Ban Chủ nhiệm ghim được bài. */}
        {board && !post && (
          <div className="flex w-full items-center gap-2.5 rounded-xl bg-apc-gold-pale px-3.5 py-2 sm:ml-auto sm:w-auto">
            <Icon name="push_pin" className="text-[21px] text-[#6B4700]" />
            <div className="min-w-0 flex-1 leading-snug [&>button]:w-full [&>button]:flex-row-reverse [&>button]:justify-between [&>button]:font-extrabold">
              <Switch label="Quan trọng" checked={pinned} onChange={setPinned} />
              <p className="text-[14.5px] text-[#6B4700]">Ghim lên đầu Bảng tin {target?.departmentId ? 'của ban' : 'của cả CLB'}</p>
            </div>
          </div>
        )}
      </div>

      {errors.message && (
        <p role="alert" className="rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
          {errors.message}
        </p>
      )}
      <div className="admin-actions items-center !px-0">
        {readers && <p className="mr-auto text-[14.5px] text-muted max-sm:w-full max-sm:text-center">{readers}</p>}
        <span className="contents max-sm:hidden">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        </span>
        <Button type="submit" disabled={pending || uploading || (!post && !target)}>
          <Icon name={post ? 'check' : 'send'} className="text-[20px]" />
          {pending ? 'Đang gửi…' : post ? 'Lưu bài' : 'Đăng bài'}
        </Button>
      </div>
    </form>
  )
}
