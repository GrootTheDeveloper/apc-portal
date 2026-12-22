import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { emptyEventForm, type EventFormValues, toEventPayload } from './eventForm'
import { EventForm } from './EventMainForm'
import type { AdminEvent } from './types'
import { useEventDepartments } from './useEventDepartments'

/**
 * PAGE-MGT-EVT-02: tạo sự kiện. Ban Chủ nhiệm, hoặc quản lý ban với buổi của ban mình, công bố được luôn; còn lại thì gửi duyệt.
 * API kiểm lại quyền ở cả hai bước.
 */
export function AdminEventNewPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { isBoard, managed, fullName, loading } = useEventDepartments()
  /** bản nháp đã tạo ở lần bấm trước mà bước công bố bị lỗi: bấm lại thì sửa bản đó, không tạo buổi thứ hai */
  const draftId = useRef<string | null>(null)

  async function saveDraft(values: EventFormValues) {
    const body = toEventPayload(values)
    const saved = draftId.current
      ? await api<AdminEvent>(`/admin/events/${draftId.current}`, { method: 'PATCH', body: toEventPayload(values, { lockAudience: !isBoard }) })
      : await api<AdminEvent>('/admin/events', { body })
    draftId.current = saved.id
    return saved
  }

  if (loading) return <AsyncState loading skeleton="record" empty={false}>{null}</AsyncState>
  return (
    <main>
      <h1 className="sr-only">Tạo sự kiện</h1>
      <EventForm
        // Quản lý ban thì buổi thuộc ban mình; người tạo là người trả lời câu hỏi cho tới khi đổi.
        initial={emptyEventForm({ departmentId: !isBoard && managed.length === 1 ? managed[0]! : '', contactPoint: fullName })}
        actions={(values) => [
          {
            key: 'draft',
            label: 'Lưu nháp',
            variant: 'outline',
            run: async () => {
              const { id } = await saveDraft(values)
              navigate(`/admin/events/${id}`)
              toast('Đã lưu nháp')
            },
          },
          isBoard || values.audience === 'DEPARTMENT'
            ? {
                key: 'publish',
                label: 'Công bố ngay',
                icon: 'campaign',
                variant: 'primary',
                run: async () => {
                  const { id } = await saveDraft(values)
                  const published = await api<AdminEvent>(`/admin/events/${id}/publish`, { method: 'POST' })
                  // Trang danh sách mở hộp "Sự kiện đã lên lịch" cho buổi này.
                  navigate('/admin/events', { state: { published } })
                },
              }
            : {
                key: 'request',
                label: 'Gửi duyệt',
                icon: 'send',
                variant: 'primary',
                run: async () => {
                  const { id } = await saveDraft(values)
                  await api(`/admin/events/${id}/request-publish`, { method: 'POST' })
                  navigate(`/admin/events/${id}`)
                  toast('Đã gửi Ban Chủ nhiệm duyệt')
                },
              },
        ]}
      />
    </main>
  )
}
