import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { type RecordAction, RecordBar, RecordFrame, RecordRow, RecordSection } from '../../../components/Record'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDateTime } from '../../../lib/format'
import type { RecruitmentRound, RecruitmentRoundStatus } from '../../recruitment/types'

const STATUS_CONFIG: Record<RecruitmentRoundStatus, { label: string; color: string }> = {
  DRAFT: { label: 'Bản nháp', color: 'admin-badge-gold' },
  OPEN: { label: 'Đang mở nhận đơn', color: 'admin-badge-blue' },
  CLOSED: { label: 'Đã đóng nhận đơn', color: '' },
  ARCHIVED: { label: 'Đã lưu trữ', color: '' },
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  short_text: 'Văn bản ngắn',
  long_text: 'Đoạn văn dài',
  single_choice: 'Trắc nghiệm một lựa chọn',
  multiple_choice: 'Nhiều lựa chọn (Hộp kiểm)',
}

export function AdminRecruitmentDetailPage() {
  const { id } = useParams<{ id: string }>()

  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')

  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(
    id ? `/admin/recruitment/${id}` : null,
  )

  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleStatusChange(newStatus: RecruitmentRoundStatus) {
    if (!id || !round) return

    let confirmMsg = ''
    if (newStatus === 'OPEN') {
      confirmMsg = 'Bạn có chắc chắn muốn mở đợt tuyển này? Đợt tuyển sẽ hiển thị công khai trên website.'
    } else if (newStatus === 'CLOSED') {
      confirmMsg = 'Bạn có chắc muốn đóng đợt tuyển? Ứng viên sẽ không thể gửi thêm hồ sơ.'
    } else if (newStatus === 'ARCHIVED') {
      confirmMsg = 'Bạn có chắc muốn lưu trữ đợt tuyển này vào kho lưu trữ?'
    }

    if (confirmMsg && !window.confirm(confirmMsg)) {
      return
    }

    setUpdatingStatus(true)
    setErrorMessage(null)

    try {
      await api(`/admin/recruitment/${id}/status`, {
        method: 'POST',
        body: { status: newStatus },
      })
      reload()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message)
      } else {
        setErrorMessage('Không thể chuyển trạng thái đợt tuyển. Vui lòng thử lại.')
      }
    } finally {
      setUpdatingStatus(false)
    }
  }

  const statusAction = (label: string, icon: string, status: RecruitmentRoundStatus) => ({
    group: 'Trạng thái',
    label,
    icon,
    onClick: () => {
      if (!updatingStatus) void handleStatusChange(status)
    },
  })
  const actions: RecordAction[] = round
    ? [
        ...(isBoard ? [{ group: 'Nội dung', label: 'Chỉnh sửa', icon: 'edit', to: `/admin/recruitment/${round.id}/edit` }] : []),
        { group: 'Nội dung', label: 'Xem trước giao diện', icon: 'visibility', to: `/admin/recruitment/${round.id}/preview` },
        ...(isBoard && round.status === 'DRAFT' ? [statusAction('Mở nhận đơn', 'campaign', 'OPEN')] : []),
        ...(isBoard && round.status === 'OPEN' ? [statusAction('Đóng nhận đơn', 'lock', 'CLOSED')] : []),
        ...(isBoard && round.status === 'CLOSED' ? [statusAction('Lưu trữ đợt tuyển', 'archive', 'ARCHIVED')] : []),
      ]
    : []

  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!round} onRetry={reload} emptyText="Không tìm thấy đợt tuyển.">
        {round && (
          <>
            {errorMessage && <p role="alert" className="admin-note admin-note-red">{errorMessage}</p>}
            <RecordBar actions={actions} />
            <RecordFrame
              side={
                <>
                  <div className="record-group">
                    {isBoard && (
                      <div className="flex justify-end">
                        <Link className="admin-icon bg-soft" to={`/admin/recruitment/${round.id}/edit`} aria-label="Chỉnh sửa" title="Chỉnh sửa">
                          <Icon name="edit" className="text-[20px]" />
                        </Link>
                      </div>
                    )}
                    <h1 className="text-center text-[18px] font-bold [overflow-wrap:anywhere]">{round.title}</h1>
                    <p className="mt-1 text-center">
                      <span className={`admin-badge ${STATUS_CONFIG[round.status].color}`}>{STATUS_CONFIG[round.status].label}</span>
                    </p>
                  </div>
                  <dl className="record-group">
                    <RecordRow label="Mở nhận đơn">{formatDateTime(round.opensAt)}</RecordRow>
                    <RecordRow label="Đóng nhận đơn">{formatDateTime(round.closesAt)}</RecordRow>
                  </dl>
                  <dl className="record-group">
                    <RecordRow label="Đường dẫn">/recruitment/{round.slug}</RecordRow>
                    <RecordRow label="Trang công khai">{round.status === 'OPEN' ? 'Đang công khai' : 'Chưa công khai'}</RecordRow>
                  </dl>
                  <dl className="record-group">
                    {round.departments?.length ? (
                      round.departments.map((dept, index) => (
                        <RecordRow key={dept.id} label={index === 0 ? 'Ban tuyển' : ''}>
                          <span title={dept.description ?? undefined}>{dept.name}</span> <span className="admin-badge">{dept.code}</span>
                        </RecordRow>
                      ))
                    ) : (
                      <RecordRow label="Ban tuyển" empty="Chưa chọn ban nào" />
                    )}
                  </dl>
                </>
              }
            >
              <RecordSection icon="group_add" title="Hồ sơ ứng tuyển">
                <dl>
                  <RecordRow label="Đã nộp" action={<Link to={`/admin/recruitment/${round.id}/applications`}>Xem danh sách</Link>}>
                    <b className="text-[18px] text-apc-blue">{round._count?.applications ?? 0}</b> <span className="text-muted">hồ sơ</span>
                  </RecordRow>
                </dl>
              </RecordSection>
              <RecordSection icon="notes" title="Mô tả">
                <p className="max-w-[90ch] whitespace-pre-line py-1 [overflow-wrap:anywhere]">{round.description}</p>
                <dl className="[&_dd]:whitespace-pre-line">
                  <RecordRow label="Đối tượng">{round.audience}</RecordRow>
                  <RecordRow label="Yêu cầu">{round.requirements}</RecordRow>
                </dl>
              </RecordSection>
              <RecordSection icon="quiz" title={`Câu hỏi (${round.questions?.length ?? 0})`}>
                {!round.questions?.length ? (
                  <p className="py-1 text-[14px] italic text-muted">Đợt tuyển chưa có câu hỏi riêng</p>
                ) : (
                  <ol>
                    {round.questions.map((q, idx) => (
                      <li key={q.id || idx} className={`flex items-baseline justify-between gap-3 py-1.5 ${q.hidden ? 'opacity-60' : ''}`}>
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          {idx + 1}. {q.label}
                          {q.required && <span className="font-bold text-apc-red"> *</span>}
                          {!!q.options?.length && <p className="text-[14px] text-muted">{q.options.map((option) => option.label).join(' · ')}</p>}
                        </div>
                        <div className="flex shrink-0 flex-wrap justify-end gap-1">
                          {q.required && <span className="admin-badge admin-badge-red">Bắt buộc</span>}
                          {q.hidden && <span className="admin-badge admin-badge-gold">Đã ẩn</span>}
                          <span className="admin-badge">{QUESTION_TYPE_LABELS[q.type] || q.type}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </RecordSection>
            </RecordFrame>
          </>
        )}
      </AsyncState>
    </main>
  )
}
