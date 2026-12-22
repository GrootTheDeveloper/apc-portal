import { type FormEvent, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { AdminPanel } from '../../../../components/AdminPanel'
import { useApi } from '../../../../hooks/useApi'
import { api, ApiError } from '../../../../lib/api'
import { formatDate } from '../../../../lib/format'
import type { FeaturedContentData } from '../types'

export function AdminFeaturedContentPage() {
  const { data, loading, error, reload } = useApi<FeaturedContentData>('/admin/organization/featured-content')

  return (
    <div >
      <h1 className="sr-only">Nội dung nổi bật trang chủ</h1>

      <div >
        <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
          {data && <FeaturedContentForm initial={data} reload={reload} />}
        </AsyncState>
      </div>
    </div>
  )
}

function FeaturedContentForm({
  initial,
  reload,
}: {
  initial: FeaturedContentData
  reload: () => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  // Quay lại từ trang xem trước thì vẫn là những mục vừa đánh dấu.
  const picked = (location.state as { picked?: Pick<FeaturedContentData['selected'], 'postIds' | 'eventIds'> } | null)?.picked ?? initial.selected

  const [selectedPosts, setSelectedPosts] = useState<string[]>(picked.postIds)
  const [selectedEvents, setSelectedEvents] = useState<string[]>(picked.eventIds)

  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  function toggleItem(list: string[], setList: (updater: (prev: string[]) => string[]) => void, id: string, max = 3) {
    if (list.includes(id)) {
      setList((prev) => prev.filter((x) => x !== id))
      setStatusMessage(null)
    } else {
      if (list.length >= max) {
        setStatusMessage({ type: 'error', text: `Mỗi khối có tối đa ${max} mục nổi bật. Bạn bỏ bớt một mục rồi chọn mục mới nhé.` })
        return
      }
      setList((prev) => [...prev, id])
      setStatusMessage(null)
    }
  }

  async function handlePreview() {
    const selection = { postIds: selectedPosts, eventIds: selectedEvents }
    // Ghi lựa chọn vào chính trang này trước khi đi, để cả nút Quay lại quản lý lẫn nút Lùi đều thấy lại.
    await navigate(location.pathname, { replace: true, state: { picked: selection } })
    await navigate('/', { state: { previewFeatured: selection } })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setStatusMessage(null)

    try {
      await api('/admin/organization/featured-content', {
        method: 'PUT',
        body: {
          postIds: selectedPosts,
          eventIds: selectedEvents,
        },
      })
      setStatusMessage({ type: 'success', text: 'Đã lưu nội dung nổi bật cho trang chủ.' })
      reload()
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Tụi mình chưa lưu được nội dung nổi bật. Bạn thử lại giúp nhé.'
      setStatusMessage({ type: 'error', text: message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {statusMessage && (
        <div
          className={`admin-note ${statusMessage.type === 'success' ? '' : 'admin-note-red'}`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="grid items-start gap-2 xl:grid-cols-3">
        {/* 1. Tin tức nổi bật */}
        <AdminPanel><div className="admin-body">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">Tin tức nổi bật trên trang chủ</h3>
              <p className="font-sans text-sm text-ink/75">
                Bạn có thể ghim tối đa 3 bài viết công khai. Nếu bạn chưa chọn, trang chủ sẽ hiện 3 bài mới nhất.
              </p>
            </div>
            <span className="font-code text-sm font-bold">Đã chọn: {selectedPosts.length}/3</span>
          </div>

          <div className="mt-2 divide-y divide-[#d5dde8]">
            {initial.candidates.posts.length === 0 ? (
              <p className="py-4 text-center font-code text-sm text-ink/60">Chưa có bài viết công khai nào để chọn.</p>
            ) : (
              initial.candidates.posts.map((post) => {
                const isSelected = selectedPosts.includes(post.id)
                return (
                  <label
                    key={post.id}
                    className={`flex cursor-pointer items-center justify-between py-2 transition-colors ${
                      isSelected ? 'bg-soft' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        checked={isSelected}
                        className="h-5 w-5 accent-apc-blue"
                        type="checkbox"
                        onChange={() => toggleItem(selectedPosts, setSelectedPosts, post.id, 3)}
                      />
                      <div>
                        <span className="font-bold text-ink">{post.title}</span>
                        <div className="flex gap-2 font-code text-xs text-ink/60">
                          <span className="font-bold text-apc-blue">{post.category}</span>
                          {post.publishedAt && <span>{formatDate(post.publishedAt)}</span>}
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="admin-badge admin-badge-blue">
                        Nổi bật
                      </span>
                    )}
                  </label>
                )
              })
            )}
          </div>
        </div></AdminPanel>

        {/* 2. Sự kiện nổi bật */}
        <AdminPanel><div className="admin-body">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">Sự kiện nổi bật trên trang chủ</h3>
              <p className="font-sans text-sm text-ink/75">
                Chọn tối đa 3 sự kiện công khai sắp diễn ra. Nếu chưa đủ 3, trang chủ thêm những sự kiện gần nhất. Sự kiện
                đã qua hoặc tạm hoãn thì tự nhường chỗ.
              </p>
            </div>
            <span className="font-code text-sm font-bold">Đã chọn: {selectedEvents.length}/3</span>
          </div>

          <div className="mt-2 divide-y divide-[#d5dde8]">
            {initial.candidates.events.length === 0 ? (
              <p className="py-4 text-center font-code text-sm text-ink/60">Chưa có sự kiện công khai nào sắp diễn ra.</p>
            ) : (
              initial.candidates.events.map((evt) => {
                const isSelected = selectedEvents.includes(evt.id)
                return (
                  <label
                    key={evt.id}
                    className={`flex cursor-pointer items-center justify-between py-2 transition-colors ${
                      isSelected ? 'bg-soft' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        checked={isSelected}
                        className="h-5 w-5 accent-apc-blue"
                        type="checkbox"
                        onChange={() => toggleItem(selectedEvents, setSelectedEvents, evt.id, 3)}
                      />
                      <div>
                        <span className="font-bold text-ink">{evt.title}</span>
                        <div className="flex gap-2 font-code text-xs text-ink/60">
                          <span className="font-bold text-apc-red">{evt.eventType}</span>
                          <span>{formatDate(evt.startAt)}</span>
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="admin-badge admin-badge-blue">
                        Nổi bật
                      </span>
                    )}
                  </label>
                )
              })
            )}
          </div>
        </div></AdminPanel>

        {/* 3. Dự án: xếp thứ tự ở mục Dự án */}
        <AdminPanel><div className="admin-body">
          <h3 className="text-base font-bold">Dự án trên trang chủ</h3>
          <p className="font-sans text-sm text-ink/75">
            Trang chủ hiện ba dự án đứng đầu danh sách. Bạn đổi thứ tự ở{' '}
            <Link to="/admin/content/projects" className="font-bold text-apc-blue underline">
              mục Dự án
            </Link>{' '}
            nhé.
          </p>
        </div></AdminPanel>
      </div>

      <div className="admin-actions">
        <button
          className={buttonClass('outline')}
          type="button"
          onClick={() => void handlePreview()}
        >
          Xem trước trên trang chủ
        </button>
        <Button disabled={saving} type="submit" variant="primary">
          {saving ? 'Đang lưu...' : 'Lưu nội dung nổi bật'}
        </Button>
      </div>
    </form>
  )
}
