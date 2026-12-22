import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AsyncState } from '../../../components/AsyncState'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { type RecordAction, RecordFrame, RecordHead, RecordRow, RecordSection } from '../../../components/Record'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDateTime } from '../../../lib/format'
import type { RecruitmentRound, RecruitmentRoundStatus } from '../../recruitment/types'

const STATUS_CONFIG: Record<RecruitmentRoundStatus, { label: string; color: string }> = {
  DRAFT: { label: 'Bản nháp', color: 'admin-badge-gold' },
  OPEN: { label: 'Đang mở nhận đơn', color: 'admin-badge-blue' },
  CLOSED: { label: 'Đã đóng nhận đơn', color: '' },
  ARCHIVED: { label: 'Đã lưu trữ', color: '' },
}

const STATUS_DIALOG = {
  OPEN: { title: 'Mở nhận đơn?', confirmLabel: 'Mở nhận đơn', description: 'Đợt tuyển sẽ hiển thị công khai trên website và bắt đầu nhận hồ sơ.' },
  CLOSED: { title: 'Đóng nhận đơn?', confirmLabel: 'Đóng nhận đơn', description: 'Ứng viên sẽ không gửi thêm hồ sơ được nữa.' },
  ARCHIVED: { title: 'Lưu trữ đợt tuyển?', confirmLabel: 'Lưu trữ đợt tuyển', description: 'Đợt tuyển chuyển vào kho lưu trữ. Hồ sơ đã nộp vẫn được giữ.' },
} as const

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

  const [target, setTarget] = useState<keyof typeof STATUS_DIALOG | null>(null)

  const statusAction = (label: string, icon: string, status: keyof typeof STATUS_DIALOG) => ({
    group: 'Trạng thái',
    label,
    icon,
    onClick: () => setTarget(status),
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
            <PageTitle title={round.title} />
            <RecordHead
              title={round.title}
              sub={`Nhận đơn từ ${formatDateTime(round.opensAt)} tới ${formatDateTime(round.closesAt)}`}
              badge={<span className={`admin-badge ${STATUS_CONFIG[round.status].color}`}>{STATUS_CONFIG[round.status].label}</span>}
              actions={actions}
            />
            <RecordFrame
              side={
                <>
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
                  <RecordRow label="Đã nộp" action={<Link to={`/admin/recruitment?roundId=${round.id}${round.clubYear ? `&year=${round.clubYear}` : ''}`}>Xem danh sách</Link>}>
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
            <ConfirmDialog
              open={target !== null}
              title={target ? STATUS_DIALOG[target].title : ''}
              description={target ? STATUS_DIALOG[target].description : ''}
              confirmLabel={target ? STATUS_DIALOG[target].confirmLabel : ''}
              reason="none"
              onConfirm={async () => {
                await api(`/admin/recruitment/${round.id}/status`, { body: { status: target } })
                reload()
              }}
              onClose={() => setTarget(null)}
              onReload={reload}
            />
          </>
        )}
      </AsyncState>
    </main>
  )
}
