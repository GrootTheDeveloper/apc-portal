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

const STATUS_CONFIG: Record<RecruitmentRoundStatus, { label: string; color: string; desc: string }> = {
  DRAFT: {
    label: 'Bản nháp',
    color: 'admin-badge-gold',
    desc: 'Đợt tuyển chưa công khai, ứng viên chưa thể nhìn thấy hoặc nộp hồ sơ.',
  },
  OPEN: {
    label: 'Đang mở nhận đơn',
    color: 'admin-badge-blue',
    desc: 'Đợt tuyển đang công khai trên website và đang tiếp nhận hồ sơ ứng tuyển.',
  },
  CLOSED: {
    label: 'Đã đóng nhận đơn',
    color: '',
    desc: 'Đã hết hạn hoặc đóng nhận đơn. Ứng viên không thể nộp thêm hồ sơ.',
  },
  ARCHIVED: {
    label: 'Đã lưu trữ',
    color: '',
    desc: 'Đợt tuyển đã được lưu trữ trong lịch sử, không nhận đơn và không công khai.',
  },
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
      <AsyncState loading={loading} error={error} empty={!round} onRetry={reload} emptyText="Kh?ng t?m th?y ??t tuy?n.">
        {round && (
          <>
            {errorMessage && <div className="admin-note admin-note-red">{errorMessage}</div>}
            <AdminPanel
              filters={<>
                <h1 className="admin-title">{round.title}</h1>
                <span className={'admin-badge ' + STATUS_CONFIG[round.status].color}>{STATUS_CONFIG[round.status].label}</span>
              </>}
              actions={<>
                <Link to={`/admin/recruitment/${round.id}/preview`} className={buttonClass('outline')}>
                    <span className="material-symbols-outlined text-lg">visibility</span>
                    Xem trước giao diện
                </Link>

                {isBoard && (
                  <Link to={`/admin/recruitment/${round.id}/edit`} className={buttonClass('outline')}>
                    <span className="material-symbols-outlined text-lg">edit</span>
                    Chỉnh sửa
                  </Link>
                )}

                {/* Chuyển trạng thái */}
                {isBoard && round.status === 'DRAFT' && (
                  <Button
                    variant="primary"
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange('OPEN')}
                  >
                    <span className="material-symbols-outlined text-lg">rocket_launch</span>
                    Mở nhận đơn
                  </Button>
                )}

                {isBoard && round.status === 'OPEN' && (
                  <Button
                    variant="outline"
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange('CLOSED')}
                  >
                    <span className="material-symbols-outlined text-lg">lock</span>
                    Đóng nhận đơn
                  </Button>
                )}

                {isBoard && round.status === 'CLOSED' && (
                  <Button
                    variant="outline"
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange('ARCHIVED')}
                  >
                    <span className="material-symbols-outlined text-lg">archive</span>
                    Lưu trữ đợt tuyển
                  </Button>
                )}
              </>}
            >
              <p className="admin-body text-muted">{STATUS_CONFIG[round.status].desc}</p>
            </AdminPanel>
            <div className="mt-2 grid items-start gap-2 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div className="min-w-0">
                <AdminPanel>
                  <h2 className="admin-h2">Th?ng tin ??t tuy?n</h2>
                  <dl className="admin-body admin-fields">
                    <div><dt>Th?i gian nh?n ??n</dt><dd>{formatDateTime(round.opensAt)}<br />??n {formatDateTime(round.closesAt)}</dd></div>
                    <div><dt>H? s? ?ng tuy?n</dt><dd>{round._count?.applications ?? 0} h? s? ?? n?p</dd></div>
                    <div><dt>???ng d?n c?ng khai</dt><dd>/recruitment/{round.slug}</dd></div>
                  </dl>
                </AdminPanel>
                <AdminPanel>
                  <h2 className="admin-h2">Ban chuy?n m?n ({round.departments?.length ?? 0})</h2>
                  <div className="admin-body space-y-2">
                    {!round.departments?.length ? <p className="text-muted">Ch?a ch?n ban chuy?n m?n n?o.</p> : round.departments.map((dept) => (
                      <div key={dept.id}>
                        <span className="admin-badge">{dept.code}</span> <b>{dept.name}</b>
                        {dept.description && <p className="text-muted">{dept.description}</p>}
                      </div>
                    ))}
                  </div>
                </AdminPanel>
              </div>
              <div className="min-w-0">
                <AdminPanel>
                  <h2 className="admin-h2">M? t? ??t tuy?n</h2>
                  <p className="admin-body whitespace-pre-line">{round.description}</p>
                </AdminPanel>
                <AdminPanel>
                  <h2 className="admin-h2">??i t??ng</h2>
                  <p className="admin-body whitespace-pre-line">{round.audience}</p>
                </AdminPanel>
                <AdminPanel>
                  <h2 className="admin-h2">Y?u c?u</h2>
                  <p className="admin-body whitespace-pre-line">{round.requirements}</p>
                </AdminPanel>
                <AdminPanel>
                  <h2 className="admin-h2">B? c?u h?i nghi?p v? ({round.questions?.length ?? 0})</h2>
                  <div className="admin-body space-y-3">
                    {!round.questions?.length ? <p className="text-muted">??t tuy?n ch?a thi?t l?p c?u h?i nghi?p v? ri?ng.</p> : round.questions.map((q, idx) => (
                      <div key={q.id || idx}>
                        <div className="flex flex-wrap items-center gap-2">
                          <b>{q.label}</b>
                          {q.required && <span className="admin-badge admin-badge-red">B?t bu?c</span>}
                          {q.hidden && <span className="admin-badge admin-badge-gold">?? ?n</span>}
                        </div>
                        <p className="text-muted">Lo?i c?u h?i: {QUESTION_TYPE_LABELS[q.type] || q.type}</p>
                        {q.options && q.options.length > 0 && <ul className="list-inside list-disc">{q.options.map((opt) => <li key={opt.id}>{opt.label}</li>)}</ul>}
                      </div>
                    ))}
                  </div>
                </AdminPanel>
              </div>
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}
