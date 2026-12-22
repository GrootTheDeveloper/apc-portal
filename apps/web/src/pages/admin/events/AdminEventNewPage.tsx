import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { emptyEventForm, type EventFormValues, eventTimes, isPast, toEventPayload } from './eventForm'
import { PastNote, ProposalNote } from './EventDialogs'
import { EventForm } from './EventMainForm'
import type { AdminEvent } from './types'
import { useEventDepartments } from './useEventDepartments'
import { useFormConfirm } from './useFormConfirm'

/**
 * PAGE-MGT-EVT-02: tạo sự kiện. Ban Chủ nhiệm, hoặc quản lý ban với buổi của ban mình, công bố được luôn; còn lại thì gửi duyệt.
 * API kiểm lại quyền ở cả hai bước.
 */
export function AdminEventNewPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { isBoard, managed, fullName } = useEventDepartments()
  /** bản nháp đã tạo ở lần bấm trước mà bước công bố bị lỗi: bấm lại thì sửa bản đó, không tạo buổi thứ hai */
  const draft = useRef<Pick<AdminEvent, 'id' | 'updatedAt'> | null>(null)
  async function saveDraft(values: EventFormValues) {
    const body = toEventPayload(values)
    draft.current = draft.current
      ? await api<AdminEvent>(`/admin/events/${draft.current.id}`, { method: 'PATCH', body: { ...body, updatedAt: draft.current.updatedAt } })
      : await api<AdminEvent>('/admin/events', { body })
    return draft.current
  }

  async function publish(values: EventFormValues) {
    const { id, updatedAt } = await saveDraft(values)
    const published = await api<AdminEvent>(`/admin/events/${id}/publish`, { body: { updatedAt } })
    // Trang danh sách mở hộp "Sự kiện đã lên lịch" cho buổi này.
    navigate('/admin/events', { state: { published } })
  }
  const { asking, ask, dialog } = useFormConfirm(publish)

  return (
    <main>
      <h1 className="sr-only">Tạo sự kiện</h1>
      <EventForm
        // Quản lý ban thì buổi thuộc ban mình; người tạo là người trả lời câu hỏi cho tới khi đổi.
        initial={emptyEventForm({ departmentId: !isBoard && managed.length === 1 ? managed[0]! : '', contactPoint: fullName })}
        // Bản nháp vừa bị sửa ở nơi khác: mở bản đó ra xem.
        onReload={async () => navigate(`/admin/events/${draft.current?.id}`)}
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
                // Buổi vừa tạo thì chưa thể có tờ trình được duyệt.
                run: () => (values.audience === 'PUBLIC' || isPast(eventTimes(values).startAt) ? ask(values) : publish(values)),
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
      <ConfirmDialog
        {...dialog}
        title={`Công bố ${asking?.title.trim() ?? 'buổi này'}?`}
        description={
          asking && (
            <>
              <ProposalNote event={asking} />
              <PastNote startAt={eventTimes(asking).startAt} />
            </>
          )
        }
        confirmLabel="Công bố"
      />
    </main>
  )
}
