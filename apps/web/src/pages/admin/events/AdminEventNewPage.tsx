import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { emptyEventForm, type EventFormValues, toEventPayload } from './eventForm'
import { ProposalNote } from './EventDialogs'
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
  /** buổi mở cho sinh viên đang chờ trả lời câu hỏi về tờ trình; form vẫn ở trạng thái đang gửi tới khi gọi `finish` */
  const [asking, setAsking] = useState<{ values: EventFormValues; finish: () => void } | null>(null)

  async function saveDraft(values: EventFormValues) {
    const body = toEventPayload(values)
    const saved = draftId.current
      ? await api<AdminEvent>(`/admin/events/${draftId.current}`, { method: 'PATCH', body: toEventPayload(values, { lockAudience: !isBoard }) })
      : await api<AdminEvent>('/admin/events', { body })
    draftId.current = saved.id
    return saved
  }

  async function publish(values: EventFormValues) {
    const { id } = await saveDraft(values)
    const published = await api<AdminEvent>(`/admin/events/${id}/publish`, { method: 'POST' })
    // Trang danh sách mở hộp "Sự kiện đã lên lịch" cho buổi này.
    navigate('/admin/events', { state: { published } })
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
                // Buổi vừa tạo thì chưa thể có tờ trình được duyệt.
                run: () => (values.audience === 'PUBLIC' ? new Promise<void>((finish) => setAsking({ values, finish })) : publish(values)),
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
        open={asking !== null}
        title={`Công bố ${asking?.values.title.trim() ?? 'buổi này'}?`}
        description={<ProposalNote event={{ audience: 'PUBLIC' }} />}
        confirmLabel="Công bố"
        reason="none"
        onConfirm={() => publish(asking!.values)}
        onClose={() => {
          asking?.finish()
          setAsking(null)
        }}
      />
    </main>
  )
}
