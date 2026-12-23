import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PublishBar } from '../../../components/PublishBar'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useAutoSave } from '../../../hooks/useAutoSave'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { NEWS_CATEGORIES } from '../../../lib/content'
import { formatDate } from '../../../lib/format'
import { fieldErrors } from '../../../lib/formErrors'
import { uploadedImage } from '../../../lib/image'
import { PostBody } from './PostBody'
import { type Mention, PostMentions } from './PostMentions'
import { PostOptions } from './PostOptions'
import { type AdminPostDetail, audienceError, fileSrc, initialPostValues, postChanges, type PostEvent, postPayload, type PostValues } from './postTypes'

const LIST = '/admin/content/posts'

/** Trang soạn, dùng cho cả bài mới lẫn bài đang sửa. Bài mới được tạo ở lần tự lưu đầu tiên, khi đã có tiêu đề. */
export function PostEditor({ post: initial }: { post?: AdminPostDetail }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const board = hasRole(user, 'BOARD')

  const [post, setPost] = useState(initial)
  const [values, setValues] = useState(() => initialPostValues(initial))
  const [picked, setPicked] = useState<Mention[]>([])
  const [changingCover, setChangingCover] = useState(false)
  const [returning, setReturning] = useState(false)
  /** bản mới nhất từ API: các lần lưu nối nhau không chờ React vẽ lại */
  const current = useRef(initial)
  /** những bản gửi đi mà mất mạng trước khi có trả lời: có thể API đã lưu rồi */
  const unsure = useRef<PostValues[]>([])
  /** cùng khóa cho mọi lần thử tạo bài: rớt mạng rồi thử lại thì nhận đúng bài đã tạo, không thành hai bài */
  const [createKey] = useState(() => crypto.randomUUID())
  const update = (patch: Partial<PostValues>) => setValues((previous) => ({ ...previous, ...patch }))

  function keep(next: AdminPostDetail) {
    current.current = next
    setPost(next)
  }

  async function patch(known: AdminPostDetail, value: PostValues) {
    const path = `${LIST}/${known.id}`
    const send = (updatedAt: string) => api<AdminPostDetail>(path, { method: 'PATCH', body: { ...postPayload(value), updatedAt } })
    try {
      const next = await send(known.updatedAt).catch(async (caught: unknown) => {
        if (!(caught instanceof ApiError) || caught.status !== 409 || unsure.current.length === 0) throw caught
        // Bản mới hơn trên máy chủ chính là bản của mình, chỉ câu trả lời bị rớt: lưu tiếp lên đó, đừng báo có người khác sửa.
        const saved = await api<AdminPostDetail>(path)
        if (!unsure.current.some((sent) => postChanges(sent, initialPostValues(saved)).length === 0)) throw caught
        return send(saved.updatedAt)
      })
      unsure.current = []
      return next
    } catch (caught) {
      if (caught instanceof ApiError && ['network', 'timeout'].includes(caught.code)) unsure.current.push(value)
      throw caught
    }
  }

  const save = useAutoSave(
    values,
    async (value) => {
      const { current: known } = current
      if (known) return keep(await patch(known, value))
      const created = await api<AdminPostDetail>(LIST, { body: postPayload(value), headers: { 'Idempotency-Key': createKey } })
      keep(created)
      // Đổi địa chỉ mà không qua router: chuyển route sẽ dựng lại trang, mất chữ đang gõ.
      window.history.replaceState(window.history.state, '', `${LIST}/${created.id}`)
      // Bài đã tạo từ lần thử trước thì chưa có chữ gõ thêm sau đó.
      if (postChanges(value, initialPostValues(created)).length > 0) keep(await patch(created, value))
    },
    values.title.trim() !== '' && !audienceError(values),
  )

  /** Đổi trạng thái đúng bản đang nhìn; người khác vừa sửa thì API trả 409. */
  async function act(action: 'PUBLISH' | 'SUBMIT' | 'RETURN') {
    const known = current.current!
    keep(
      await api<AdminPostDetail>(`${LIST}/${known.id}/status`, {
        method: 'PATCH',
        body: { action, updatedAt: known.updatedAt, ...(action === 'PUBLISH' && picked.length > 0 ? { mentionedUserIds: picked.map((person) => person.id) } : {}) },
      }),
    )
  }

  const internal = values.scope === 'INTERNAL'
  const canPublish = internal || !!user?.canPublishWeb
  const live = post?.live ?? null
  const waiting = post?.status === 'DRAFT' && post.submittedAt !== null
  const changes = live ? postChanges(values, live) : []
  const label = live ? 'Cập nhật bài' : canPublish ? 'Đăng bài' : 'Gửi duyệt'
  const blocked = !values.title.trim()
    ? 'Bạn đặt tiêu đề trước, tụi mình sẽ tự lưu bài giúp bạn.'
    : audienceError(values)
      ? audienceError(values)!.message
      : !values.content.trim()
        ? 'Bạn viết thêm nội dung rồi mình đi tiếp nhé.'
        : !values.summary.trim()
          ? 'Bạn viết thêm câu mở đầu nhé.'
          : !canPublish && waiting
            ? 'Bài đang chờ duyệt. Bạn vẫn sửa tiếp được.'
            : live && changes.length === 0
              ? `${internal ? 'Thành viên' : 'Khách'} đang đọc đúng bản này rồi.`
              : undefined

  const firstPublish = !canPublish
    ? [{ title: 'Người duyệt sẽ thấy bài này', note: 'Trong lúc chờ, bạn vẫn sửa tiếp được.' }]
    : internal
      ? [{ title: 'Hiện ở mục Thông báo của thành viên' }]
      : [
          { title: 'Lên trang Tin tức', note: `Mục ${values.category}` },
          ...(values.pinned ? [{ title: 'Ghim đầu trang tin', note: 'Bài đang ghim trước đó sẽ được bỏ ghim.' }] : []),
          ...(values.toFeed ? [{ title: 'Có một thẻ trên Bảng tin' }] : []),
        ]

  async function publish() {
    await act(canPublish ? 'PUBLISH' : 'SUBMIT')
    if (!canPublish) return toast('Đã gửi bài cho người duyệt')
    const { slug } = current.current!
    if (internal) toast(live ? 'Đã cập nhật thông báo' : 'Đã đăng thông báo')
    else toast(live ? 'Đã cập nhật bài trên web' : 'Bài đã lên trang Tin tức', { label: 'Xem bài', onClick: () => navigate(`/news/${slug}`) })
  }

  const events = useApi<PostEvent[]>(`${LIST}/events`).data ?? []
  const eventOptions = post?.event && !events.some((event) => event.id === post.event!.id) ? [post.event, ...events] : events
  const fields = fieldErrors(save.error)
  const cover = fileSrc(values.thumbnailUrl)
  // Bài cũ có thể mang mục ngoài danh sách: giữ lại để không âm thầm đổi khi lưu.
  const categories = [...new Set<string>([...NEWS_CATEGORIES, values.category])]

  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-start gap-x-4 gap-y-2.5">
        <h1 className="flex-1 whitespace-nowrap font-display text-[27px] font-extrabold leading-[44px] md:text-[31px]">Viết bài</h1>
        <PublishBar
          // Mở bài ra là biết bản này lưu lúc nào, chưa cần sửa gì.
          save={{ ...save, savedAt: save.savedAt ?? (initial ? new Date(initial.updatedAt) : null) }}
          {...(post ? { previewTo: `${LIST}/${post.id}/preview` } : {})}
          label={label}
          icon={canPublish ? 'publish' : 'send'}
          changes={live ? changes : firstPublish}
          {...(live ? {} : { intro: canPublish ? 'Đăng xong thì bài sẽ:' : 'Gửi duyệt xong thì:' })}
          blocked={blocked}
          extra={canPublish && !internal && <PostMentions picked={picked} onChange={setPicked} />}
          onPublish={publish}
        >
          {waiting && board && (
            <Button type="button" variant="outline" onClick={() => setReturning(true)}>
              <Icon name="undo" className="text-[20px]" />
              Trả lại bài
            </Button>
          )}
        </PublishBar>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_296px] min-[1700px]:grid-cols-[minmax(0,1fr)_420px]">
        <PostBody title={values.title} onTitle={(title) => update({ title })} initial={values.content} onContent={(content) => update({ content })} errors={fields} />

        <aside aria-label="Thông tin bài" className="grid min-w-0 gap-3.5">
          <section>
            <h2 className="mb-1.5 text-[15.5px] font-extrabold">Ảnh bìa</h2>
            {cover && (
              <>
                <img {...uploadedImage(cover, '360px')} alt="Ảnh bìa của bài" width={360} height={160} className="h-40 w-full rounded-xl bg-soft object-cover" />
                <div className="my-2 flex gap-2">
                  <Button type="button" variant="outline" aria-expanded={changingCover} onClick={() => setChangingCover(!changingCover)}>
                    <Icon name="image" className="text-[20px]" />
                    Đổi ảnh
                  </Button>
                  <Button type="button" variant="text" onClick={() => update({ thumbnailUrl: null })}>
                    Bỏ ảnh
                  </Button>
                </div>
              </>
            )}
            {(!cover || changingCover) && (
              <FileUpload
                key={cover ? 'change' : 'first'}
                purpose="CONTENT_IMAGE"
                crop={{ card: { label: 'Trên thẻ bài viết', title: values.title || 'Bài chưa đặt tên', note: values.category }, link: { title: values.title || 'Bài chưa đặt tên', note: values.summary } }}
                onUploaded={(thumbnailUrl) => {
                  update({ thumbnailUrl })
                  setChangingCover(false)
                }}
              />
            )}
            <FieldError messages={fields.thumbnailUrl} />
          </section>

          <div role="group" aria-label="Mục">
            <p className="mb-1.5 text-[15.5px] font-extrabold">Mục</p>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((category) => (
                <button key={category} type="button" aria-pressed={values.category === category} className={pillClass(values.category === category)} onClick={() => update({ category })}>
                  {category}
                </button>
              ))}
            </div>
          </div>

          <label className={labelClass}>
            Câu mở đầu
            <span className="text-[14.5px] font-normal text-muted">Hiện ở thẻ bài viết</span>
            <textarea className={`${inputClass} resize-none`} rows={4} maxLength={500} value={values.summary} aria-invalid={!!fields.summary} onChange={(event) => update({ summary: event.target.value })} />
            <FieldError messages={fields.summary} />
          </label>

          {!internal && (
            <>
              <label className={labelClass}>
                <span>
                  Bài này kể về buổi nào <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
                </span>
                <select className={inputClass} value={values.eventId ?? ''} aria-invalid={!!fields.eventId} onChange={(event) => update({ eventId: event.target.value || null })}>
                  <option value="">Không gắn buổi nào</option>
                  {eventOptions.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title}, {formatDate(event.startAt)}
                    </option>
                  ))}
                </select>
                <FieldError messages={fields.eventId} />
              </label>
              {canPublish && (
                <div className="grid justify-items-start">
                  {board && <Switch label="Ghim đầu trang tin" checked={values.pinned} onChange={(pinned) => update({ pinned })} />}
                  <Switch label="Đưa thẻ tin lên Bảng tin" checked={values.toFeed} onChange={(toFeed) => update({ toFeed })} />
                </div>
              )}
            </>
          )}

          <PostOptions values={values} onChange={update} board={board} published={!!live} fields={fields} />
        </aside>
      </div>

      <ConfirmDialog
        open={returning}
        title="Trả lại bài"
        description={`Bài sẽ về mục Nháp để ${post?.authorName} sửa tiếp. Bạn nhắn ${post?.authorName} biết cần sửa gì nhé.`}
        confirmLabel="Trả lại bài"
        reason="none"
        onConfirm={async () => {
          await save.flush()
          await act('RETURN')
          toast('Đã trả lại bài')
          navigate(`${LIST}?view=draft`)
        }}
        onClose={() => setReturning(false)}
        onReload={() => window.location.reload()}
      />
    </>
  )
}
