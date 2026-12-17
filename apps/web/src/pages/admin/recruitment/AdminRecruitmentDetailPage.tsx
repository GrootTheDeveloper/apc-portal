import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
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

  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!round} onRetry={reload} emptyText="Không tìm thấy đợt tuyển.">
        {round && (
          <>
            {errorMessage && <p role="alert" className="admin-note admin-note-red">{errorMessage}</p>}
            <AdminPanel
              filters={
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h1 className="admin-title">{round.title}</h1>
                  <span className={`admin-badge ${STATUS_CONFIG[round.status].color}`}>{STATUS_CONFIG[round.status].label}</span>
                </div>
              }
              actions={
                <>
                  <Link to={`/admin/recruitment/${round.id}/preview`} className={buttonClass('outline')}>
                    Xem trước giao diện
                  </Link>
                  {isBoard && (
                    <Link to={`/admin/recruitment/${round.id}/edit`} className={buttonClass('outline')}>
                      Chỉnh sửa
                    </Link>
                  )}
                  {/* Chuyển trạng thái */}
                  {isBoard && round.status === 'DRAFT' && (
                    <Button disabled={updatingStatus} onClick={() => handleStatusChange('OPEN')}>
                      Mở nhận đơn
                    </Button>
                  )}
                  {isBoard && round.status === 'OPEN' && (
                    <Button variant="outline" disabled={updatingStatus} onClick={() => handleStatusChange('CLOSED')}>
                      Đóng nhận đơn
                    </Button>
                  )}
                  {isBoard && round.status === 'CLOSED' && (
                    <Button variant="outline" disabled={updatingStatus} onClick={() => handleStatusChange('ARCHIVED')}>
                      Lưu trữ đợt tuyển
                    </Button>
                  )}
                </>
              }
            >
              <div className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
                <div className="min-w-0 border-[#d5dde8] max-lg:border-b lg:border-r">
                  <section>
                    <h2 className="admin-h2">Thông tin đợt tuyển</h2>
                    <dl className="admin-body admin-fields">
                      <div>
                        <dt>Thời gian nhận đơn</dt>
                        <dd>
                          {formatDateTime(round.opensAt)}
                          <br />
                          đến {formatDateTime(round.closesAt)}
                        </dd>
                      </div>
                      <div>
                        <dt>Hồ sơ ứng tuyển</dt>
                        <dd>{round._count?.applications ?? 0} hồ sơ đã nộp</dd>
                      </div>
                      <div>
                        <dt>Đường dẫn công khai</dt>
                        <dd>
                          /recruitment/{round.slug}
                          <span className="block text-muted">{round.status === 'OPEN' ? 'Đang công khai' : 'Chưa công khai'}</span>
                        </dd>
                      </div>
                    </dl>
                  </section>
                  <section className="border-t border-[#d5dde8]">
                    <h2 className="admin-h2">Ban chuyên môn ({round.departments?.length ?? 0})</h2>
                    {!round.departments?.length ? (
                      <p className="admin-body text-muted">Chưa chọn ban chuyên môn nào.</p>
                    ) : (
                      <ul className="admin-body space-y-2">
                        {round.departments.map((dept) => (
                          <li key={dept.id}>
                            <span className="admin-badge">{dept.code}</span> <b>{dept.name}</b>
                            {dept.description && <p className="line-clamp-2 text-muted">{dept.description}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                <div className="min-w-0">
                  <section>
                    <h2 className="admin-h2">Mô tả đợt tuyển</h2>
                    <p className="admin-body whitespace-pre-line">{round.description}</p>
                  </section>
                  <section className="border-t border-[#d5dde8]">
                    <h2 className="admin-h2">Đối tượng và yêu cầu</h2>
                    <dl className="admin-body admin-form">
                      <div>
                        <dt className="text-[13px] font-bold text-muted">Đối tượng</dt>
                        <dd className="whitespace-pre-line">{round.audience || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-[13px] font-bold text-muted">Yêu cầu</dt>
                        <dd className="whitespace-pre-line">{round.requirements || '—'}</dd>
                      </div>
                    </dl>
                  </section>
                  <section className="border-t border-[#d5dde8]">
                    <h2 className="admin-h2">Bộ câu hỏi nghiệp vụ ({round.questions?.length ?? 0})</h2>
                    {!round.questions?.length ? (
                      <p className="admin-body text-muted">Đợt tuyển chưa thiết lập câu hỏi nghiệp vụ riêng.</p>
                    ) : (
                      <ol className="divide-y divide-[#d5dde8]">
                        {round.questions.map((q, idx) => (
                          <li key={q.id || idx} className={`px-3 py-2 ${q.hidden ? 'opacity-60' : ''}`}>
                            <div className="flex flex-wrap items-center gap-2">
                              <b>
                                Câu {idx + 1}: {q.label}
                              </b>
                              {q.required && <span className="admin-badge admin-badge-red">Bắt buộc</span>}
                              {q.hidden && <span className="admin-badge admin-badge-gold">Đã ẩn</span>}
                            </div>
                            <p className="text-muted">{QUESTION_TYPE_LABELS[q.type] || q.type}</p>
                            {q.options && q.options.length > 0 && (
                              <ul className="list-inside list-disc">
                                {q.options.map((opt) => (
                                  <li key={opt.id}>{opt.label}</li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </div>
              </div>
            </AdminPanel>
          </>
        )}
      </AsyncState>
    </main>
  )
}
