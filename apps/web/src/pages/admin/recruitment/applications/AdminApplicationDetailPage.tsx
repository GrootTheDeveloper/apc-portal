import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog, type ConfirmValues } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDateTime } from '../../../../lib/format'
import { fieldErrors } from '../../../../lib/formErrors'
import type {
  ApplicationDetail,
  ApplicationStatus,
  RecruitmentQuestion,
} from '../../../recruitment/types'
import { getConvertActionState } from './applicationConvertState'

const STATUS_CONFIG: Record<
  ApplicationStatus,
  { label: string; badgeClass: string; desc: string }
> = {
  NEW: {
    label: 'Mới nộp',
    badgeClass: 'admin-badge-gold',
    desc: 'Hồ sơ vừa nộp, chưa được chuyển vào danh sách xét duyệt.',
  },
  REVIEWING: {
    label: 'Đang xét duyệt',
    badgeClass: 'admin-badge-gold',
    desc: 'Hồ sơ đang trong quá trình sàng lọc và đánh giá ban đầu.',
  },
  INTERVIEW: {
    label: 'Mời phỏng vấn',
    badgeClass: 'admin-badge-blue',
    desc: 'Ứng viên đã vượt qua vòng hồ sơ và được mời tham gia phỏng vấn.',
  },
  ACCEPTED: {
    label: 'Đã chấp nhận',
    badgeClass: 'admin-badge-ink',
    desc: 'Hồ sơ trúng tuyển (kết quả cuối cùng).',
  },
  REJECTED: {
    label: 'Không chấp nhận',
    badgeClass: 'admin-badge-red',
    desc: 'Hồ sơ không trúng tuyển (kết quả cuối cùng).',
  },
  WITHDRAWN: {
    label: 'Đã rút đơn',
    badgeClass: '',
    desc: 'Hồ sơ đã được rút, dừng quá trình ứng tuyển.',
  },
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  short_text: 'Văn bản ngắn',
  long_text: 'Đoạn văn dài',
  single_choice: 'Trắc nghiệm một lựa chọn',
  multiple_choice: 'Nhiều lựa chọn (Hộp kiểm)',
}

export function AdminApplicationDetailPage() {
  const { id, applicationId } = useParams<{ id: string; applicationId: string }>()
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')

  const { data: app, loading, error, reload } = useApi<ApplicationDetail>(
    id && applicationId ? `/admin/recruitment/${id}/applications/${applicationId}` : null,
  )
  const convertAction = getConvertActionState(user, app)

  // Trạng thái modal đổi trạng thái
  const [targetStatus, setTargetStatus] = useState<ApplicationStatus | null>(null)
  const [convertModalOpen, setConvertModalOpen] = useState(false)

  async function handleConfirmStatusChange(values: ConfirmValues) {
    if (!id || !applicationId || !app || !targetStatus) return

    await api(`/admin/recruitment/${id}/applications/${applicationId}/status`, {
      method: 'POST',
      body: {
        status: targetStatus,
        reason: values.reason || undefined,
        updatedAt: app.updatedAt,
      },
    })

    setTargetStatus(null)
    reload()
  }

  function renderAnswer(question: RecruitmentQuestion, answers: Record<string, unknown> | null) {
    if (!answers || answers[question.id] === undefined || answers[question.id] === null) {
      return <span className="text-muted">(Không trả lời)</span>
    }

    const val = answers[question.id]

    if (question.type === 'single_choice') {
      const selectedOption = question.options?.find((opt) => opt.id === val)
      return (
        <span>
          {selectedOption ? selectedOption.label : String(val)}
        </span>
      )
    }

    if (question.type === 'multiple_choice' && Array.isArray(val)) {
      if (val.length === 0) return <span className="text-muted">(Không chọn)</span>
      const selectedLabels = val.map((optId) => {
        const option = question.options?.find((opt) => opt.id === optId)
        return option ? option.label : String(optId)
      })
      return (
        <ul className="list-inside list-disc">
          {selectedLabels.map((lbl, idx) => (
            <li key={idx}>
              {lbl}
            </li>
          ))}
        </ul>
      )
    }

    return <p className="whitespace-pre-line">{String(val)}</p>
  }

  return (
    <main>
      <AsyncState
        loading={loading}
        error={error}
        empty={!app}
        emptyText="Không tìm thấy thông tin hồ sơ ứng tuyển."
        onRetry={reload}
      >
        {app && (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="admin-title">{app.applicantName}</h1>
              <span className={`admin-badge ${STATUS_CONFIG[app.status]?.badgeClass ?? ''}`}>
                {STATUS_CONFIG[app.status]?.label ?? app.status}
              </span>
              <p className="text-muted">
                Mã hồ sơ {app.profileCode} · Nộp {formatDateTime(app.submittedAt)} · Cập nhật {formatDateTime(app.updatedAt)}
              </p>
            </div>

            <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1fr)_380px]">
              {/* Cột trái: thông tin ứng viên và câu trả lời */}
              <div className="min-w-0">
                <AdminPanel>
                  <h2 className="admin-h2">Thông tin ứng viên</h2>
                  <dl className="admin-body admin-fields">
                    <div>
                      <dt>Email</dt>
                      <dd>{app.applicantEmail}</dd>
                    </div>
                    <div>
                      <dt>MSSV</dt>
                      <dd>{app.studentId}</dd>
                    </div>
                    <div>
                      <dt>Ban mong muốn</dt>
                      <dd>{app.desiredDepartment?.name ?? 'Chưa chọn'}</dd>
                    </div>
                    <div>
                      <dt>Khoa / Viện</dt>
                      <dd>{app.faculty || '—'}</dd>
                    </div>
                    <div>
                      <dt>Chuyên ngành</dt>
                      <dd>{app.major || '—'}</dd>
                    </div>
                    <div>
                      <dt>Niên khóa</dt>
                      <dd>{app.cohort || '—'}</dd>
                    </div>
                    <div className="col-span-full">
                      <dt>Kỹ năng sở trường</dt>
                      <dd className="whitespace-pre-line">{app.skills || '—'}</dd>
                    </div>
                    <div className="col-span-full">
                      <dt>Kinh nghiệm & Dự án</dt>
                      <dd className="whitespace-pre-line">{app.experience || '—'}</dd>
                    </div>
                  </dl>
                </AdminPanel>

                <AdminPanel>
                  <h2 className="admin-h2">Câu hỏi bổ sung của đợt tuyển</h2>
                  {app.recruitmentRound.questions && app.recruitmentRound.questions.length > 0 ? (
                    <ol className="divide-y divide-[#d5dde8]">
                      {app.recruitmentRound.questions.map((q, idx) => (
                        <li key={q.id} className="px-3 py-2">
                          <h3 className="font-bold">
                            Câu {idx + 1}: {q.label}
                          </h3>
                          <p className="text-[13px] text-muted">
                            {QUESTION_TYPE_LABELS[q.type] ?? q.type}
                            {q.required && ' · Bắt buộc'}
                          </p>
                          <div className="mt-1">{renderAnswer(q, app.answers)}</div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="admin-body text-muted">Đợt tuyển này không cấu hình câu hỏi bổ sung nào.</p>
                  )}
                </AdminPanel>
              </div>

              {/* Cột phải: thao tác xét duyệt, ghi chú, lịch sử */}
              <div className="min-w-0">
                <AdminPanel>
                  <h2 className="admin-h2">Thao tác xét duyệt</h2>
                  <div className="admin-body flex flex-col gap-3">
                    <p className="text-muted">{STATUS_CONFIG[app.status]?.desc}</p>

                    {/* NEW và REVIEWING: mọi quản lý đi được bước kế; chốt kết quả và rút đơn chỉ BOARD */}
                    {(['NEW', 'REVIEWING'].includes(app.status) || (app.status === 'INTERVIEW' && isBoard)) && (
                      <div className="flex flex-wrap gap-2">
                        {app.status === 'NEW' && (
                          <Button onClick={() => setTargetStatus('REVIEWING')}>Đưa vào xét duyệt</Button>
                        )}
                        {app.status === 'REVIEWING' && (
                          <Button onClick={() => setTargetStatus('INTERVIEW')}>Mời phỏng vấn</Button>
                        )}
                        {isBoard && app.status !== 'NEW' && (
                          <>
                            <Button
                              variant={app.status === 'INTERVIEW' ? 'primary' : 'outline'}
                              onClick={() => setTargetStatus('ACCEPTED')}
                            >
                              {app.status === 'INTERVIEW' ? 'Chốt Đã chấp nhận' : 'Chấp nhận ứng viên'}
                            </Button>
                            <Button variant="outline" onClick={() => setTargetStatus('REJECTED')}>
                              Không chấp nhận
                            </Button>
                          </>
                        )}
                        {isBoard && (
                          <Button variant="outline" onClick={() => setTargetStatus('WITHDRAWN')}>
                            Rút đơn ứng viên
                          </Button>
                        )}
                      </div>
                    )}
                    {app.status === 'INTERVIEW' && !isBoard && (
                      <p>Hồ sơ đã được xếp lịch phỏng vấn. Chỉ Ban Chủ nhiệm mới có quyền chốt kết quả tuyển chọn.</p>
                    )}

                    {/* Trạng thái ACCEPTED: Chuyển thành viên (R6, FLOW-08, BR-06) */}
                    {convertAction === 'ALREADY_CONVERTED' && (
                      <div>
                        <p className="font-bold">
                          Đã tạo tài khoản thành viên{app.convertedAt && ` lúc ${formatDateTime(app.convertedAt)}`}
                        </p>
                        <p className="[overflow-wrap:anywhere]">
                          @{app.convertedUser?.username ?? '—'}
                          {app.convertedUser?.fullName && ` (${app.convertedUser.fullName})`}
                        </p>
                        <Link to={`/admin/members/${app.convertedUserId}`} className="font-bold text-apc-blue hover:underline">
                          Xem trang chi tiết thành viên
                        </Link>
                      </div>
                    )}

                    {convertAction === 'CAN_CONVERT' && (
                      <div>
                        <Button onClick={() => setConvertModalOpen(true)}>Tạo tài khoản thành viên</Button>
                      </div>
                    )}

                    {convertAction === 'BOARD_ONLY' && <p>Ban Chủ nhiệm sẽ tạo tài khoản thành viên chính thức.</p>}

                    {/* Trạng thái kết thúc: REJECTED, WITHDRAWN */}
                    {['REJECTED', 'WITHDRAWN'].includes(app.status) && <p>Không thể chuyển trạng thái thêm nữa.</p>}
                  </div>
                </AdminPanel>

                <InternalNoteCard
                  key={app.id + app.updatedAt}
                  app={app}
                  roundId={id!}
                  applicationId={applicationId!}
                  onReload={reload}
                />

                <AdminPanel>
                  <h2 className="admin-h2">Lịch sử thay đổi trạng thái</h2>
                  {app.statusHistories && app.statusHistories.length > 0 ? (
                    <ul className="divide-y divide-[#d5dde8]">
                      {app.statusHistories.map((hist) => (
                        <li key={hist.id} className="px-3 py-2">
                          <p>
                            {STATUS_CONFIG[hist.fromStatus]?.label ?? hist.fromStatus} &rarr;{' '}
                            <span className={`admin-badge ${STATUS_CONFIG[hist.toStatus]?.badgeClass ?? ''}`}>
                              {STATUS_CONFIG[hist.toStatus]?.label ?? hist.toStatus}
                            </span>
                          </p>
                          {hist.reason && <p className="[overflow-wrap:anywhere]">Lý do: {hist.reason}</p>}
                          <p className="text-[13px] text-muted">
                            {hist.changedBy?.fullName ?? 'Ứng viên'} · {formatDateTime(hist.changedAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="admin-body text-muted">Chưa có thay đổi trạng thái nào được ghi nhận.</p>
                  )}
                </AdminPanel>
              </div>
            </div>

            {/* Modal ConfirmDialog chuyển trạng thái */}
            {targetStatus && (
              <ConfirmDialog
                open={Boolean(targetStatus)}
                title={
                  targetStatus === 'WITHDRAWN'
                    ? 'Xác nhận rút đơn ứng viên'
                    : targetStatus === 'ACCEPTED'
                      ? 'Xác nhận Chấp nhận ứng viên'
                      : targetStatus === 'REJECTED'
                        ? 'Xác nhận Không chấp nhận ứng viên'
                        : targetStatus === 'INTERVIEW'
                          ? 'Xác nhận Mời phỏng vấn'
                          : 'Xác nhận Chuyển trạng thái'
                }
                description={
                  targetStatus === 'WITHDRAWN' ? (
                    <div>
                      <p>
                        Bạn đang rút hồ sơ của ứng viên <strong>{app.applicantName}</strong>. 
                        Sau khi rút, ứng viên sẽ nhận được email thông báo và hồ sơ sẽ bị dừng tuyển dụng.
                      </p>
                      <p className="mt-2 font-bold text-apc-red">
                        Hành động này không thể hoàn tác. Bạn bắt buộc phải cung cấp lý do rút đơn.
                      </p>
                    </div>
                  ) : targetStatus === 'ACCEPTED' ? (
                    <div>
                      <p>
                        Chấp nhận hồ sơ của <strong>{app.applicantName}</strong> vào đợt tuyển thành viên.
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        Ứng viên sẽ nhận được email thông báo trúng tuyển và kết quả sẽ được ghi vào nhật ký.
                      </p>
                    </div>
                  ) : targetStatus === 'REJECTED' ? (
                    <div>
                      <p>
                        Bạn có chắc chắn chuyển hồ sơ của <strong>{app.applicantName}</strong> sang trạng thái Không chấp nhận?
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        Ứng viên sẽ nhận được email thông báo kết quả.
                      </p>
                    </div>
                  ) : (
                    <p>
                      Chuyển hồ sơ của <strong>{app.applicantName}</strong> sang trạng thái{' '}
                      <strong>{STATUS_CONFIG[targetStatus]?.label ?? targetStatus}</strong>.
                    </p>
                  )
                }
                confirmLabel={
                  targetStatus === 'WITHDRAWN'
                    ? 'Rút đơn ngay'
                    : targetStatus === 'REJECTED'
                      ? 'Không chấp nhận'
                      : targetStatus === 'ACCEPTED'
                        ? 'Chấp nhận ứng viên'
                        : 'Xác nhận'
                }
                danger={targetStatus === 'WITHDRAWN' || targetStatus === 'REJECTED'}
                reason={targetStatus === 'WITHDRAWN' ? 'required' : 'optional'}
                onConfirm={handleConfirmStatusChange}
                onClose={() => setTargetStatus(null)}
                onReload={reload}
              />
            )}

            {/* Modal Chuyển hồ sơ thành thành viên (R6, FLOW-08, BR-06, STATE-03) */}
            {convertModalOpen && (
              <ConvertMemberModal
                app={app}
                roundId={id!}
                applicationId={applicationId!}
                onClose={() => setConvertModalOpen(false)}
                onSuccess={() => {
                  reload()
                }}
              />
            )}
          </>
        )}
      </AsyncState>
    </main>
  )
}

function InternalNoteCard({
  app,
  roundId,
  applicationId,
  onReload,
}: {
  app: ApplicationDetail
  roundId: string
  applicationId: string
  onReload: () => void
}) {
  const [internalNote, setInternalNote] = useState(app.internalNote ?? '')
  const [savingNote, setSavingNote] = useState(false)
  const [noteSuccess, setNoteSuccess] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)

  async function handleSaveNote() {
    setSavingNote(true)
    setNoteError(null)
    setNoteSuccess(false)

    try {
      await api(`/admin/recruitment/${roundId}/applications/${applicationId}/review`, {
        method: 'PATCH',
        body: {
          internalNote: internalNote.trim() || null,
          updatedAt: app.updatedAt,
        },
      })
      setNoteSuccess(true)
      onReload()
    } catch (err) {
      if (err instanceof ApiError) {
        setNoteError(err.message)
      } else {
        setNoteError('Không thể lưu ghi chú. Vui lòng thử lại.')
      }
    } finally {
      setSavingNote(false)
    }
  }

  return (
    <AdminPanel>
      <h2 className="admin-h2">Ghi chú nội bộ</h2>
      <div className="admin-body flex flex-col gap-2">
        {noteSuccess && (
          <p role="status" className="admin-note">
            Ghi chú đã được lưu thành công!
          </p>
        )}
        {noteError && (
          <p role="alert" className="admin-note admin-note-red">
            {noteError}
          </p>
        )}
        <label className={labelClass}>
          Không hiển thị cho ứng viên khi tra cứu
          <textarea
            rows={4}
            value={internalNote}
            onChange={(e) => setInternalNote(e.target.value)}
            placeholder="Ghi nhận xét, đánh giá phỏng vấn, điểm mạnh, điểm yếu của ứng viên..."
            className={inputClass}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-muted">
            {app.reviewedBy && (
              <>
                Duyệt lần cuối: {app.reviewedBy.fullName}
                {app.reviewedAt && ` (${formatDateTime(app.reviewedAt)})`}
              </>
            )}
          </p>
          <Button variant="outline" onClick={handleSaveNote} disabled={savingNote}>
            {savingNote ? 'Đang lưu...' : 'Lưu ghi chú'}
          </Button>
        </div>
      </div>
    </AdminPanel>
  )
}

function ConvertMemberModal({
  app,
  roundId,
  applicationId,
  onClose,
  onSuccess,
}: {
  app: ApplicationDetail
  roundId: string
  applicationId: string
  onClose: () => void
  onSuccess: () => void
}) {
  const departments = useApi<{ id: string; name: string }[]>('/admin/accounts/departments')
  const suggestion = useApi<{ suggestedUsername: string }>(
    `/admin/recruitment/${roundId}/applications/${applicationId}/suggest-username`,
  )
  const [customUsername, setCustomUsername] = useState<string | null>(null)
  const username = customUsername ?? suggestion.data?.suggestedUsername ?? ''
  const [departmentId, setDepartmentId] = useState(app.desiredDepartmentId ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [copiedPassword, setCopiedPassword] = useState(false)
  const [copiedCredentials, setCopiedCredentials] = useState(false)
  const [error, setError] = useState<{
    message: string
    existingUserId?: string
    fields?: Record<string, string[]>
  } | null>(null)
  const [result, setResult] = useState<{
    alreadyConverted: boolean
    user: { id: string; username: string; fullName: string; email: string }
    temporaryPassword?: string
  } | null>(null)

  function handleResetSuggestion() {
    setCustomUsername(null)
    suggestion.reload()
  }

  function handleCloseModal() {
    // Xóa mật khẩu tạm khỏi component state, không lưu vào local storage (STATE-03)
    setResult(null)
    onClose()
    if (result) onSuccess()
  }

  /** Đóng bằng ×, Esc hoặc bấm ra ngoài: không đóng khi đang gửi; mật khẩu tạm chỉ hiện một lần nên hỏi lại. */
  function requestClose() {
    if (submitting) return
    if (result?.temporaryPassword && !window.confirm('Mật khẩu tạm chỉ hiện một lần. Bạn đã lưu lại và muốn đóng?')) return
    handleCloseModal()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      const res = await api<{
        alreadyConverted: boolean
        user: { id: string; username: string; fullName: string; email: string }
        temporaryPassword?: string
      }>(`/admin/recruitment/${roundId}/applications/${applicationId}/convert`, {
        method: 'POST',
        body: {
          username: username.trim(),
          departmentId: departmentId || null,
        },
      })
      setResult(res)
    } catch (caught) {
      if (caught instanceof ApiError) {
        const existingId = (caught.data as { existingUserId?: string } | undefined)?.existingUserId
        setError({
          message: caught.message,
          existingUserId: existingId,
          fields: fieldErrors(caught),
        })
      } else {
        setError({
          message: 'Không thể tạo tài khoản thành viên. Vui lòng thử lại.',
        })
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCopyPassword() {
    if (!result?.temporaryPassword) return
    await navigator.clipboard.writeText(result.temporaryPassword)
    setCopiedPassword(true)
    setTimeout(() => setCopiedPassword(false), 2500)
  }

  async function handleCopyCredentials() {
    if (!result?.temporaryPassword) return
    const credentialsText = `Tên đăng nhập: ${result.user.username}\nMật khẩu tạm thời: ${result.temporaryPassword}\n(Hạn sử dụng: 72 giờ — Yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên)`
    await navigator.clipboard.writeText(credentialsText)
    setCopiedCredentials(true)
    setTimeout(() => setCopiedCredentials(false), 2500)
  }

  return (
    <AdminModal narrow title="Xác nhận tạo thành viên" onClose={requestClose}>
      {result ? (
        <>
          {result.alreadyConverted ? (
            <div className="admin-note admin-note-gold">
              <p>Hồ sơ này đã được chuyển thành viên trước đó.</p>
              <p>
                Tài khoản: @{result.user.username} ({result.user.fullName})
              </p>
            </div>
          ) : (
            /* STATE-03: Hiện mật khẩu tạm một lần duy nhất */
            <>
              <p className="admin-note">
                Tạo tài khoản thành viên thành công! {result.user.fullName} (@{result.user.username}) đang ở trạng thái Chờ kích
                hoạt.
              </p>
              <div role="status" className="rounded-md bg-ink p-4 text-paper">
                <p className="text-[13px] font-bold text-apc-gold-soft">Mật khẩu tạm, chỉ hiển thị một lần duy nhất</p>
                <p className="mt-2">
                  Tên đăng nhập: <strong>@{result.user.username}</strong>
                </p>
                <p className="mt-1 select-all break-all font-code text-[22px] font-bold tracking-wide">{result.temporaryPassword}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="light" onClick={handleCopyPassword}>
                    {copiedPassword ? '✓ Đã chép' : 'Sao chép mật khẩu'}
                  </Button>
                  <Button variant="light" onClick={handleCopyCredentials}>
                    {copiedCredentials ? '✓ Đã chép thông tin đăng nhập' : 'Sao chép thông tin đăng nhập'}
                  </Button>
                </div>
                <p className="mt-3 text-paper/80">
                  Mật khẩu hết hạn sau 72 giờ. Hãy gửi thông tin này cho thành viên qua kênh nội bộ an toàn.
                </p>
              </div>
            </>
          )}
          <div className="admin-actions mt-2">
            <Link to={`/admin/members/${result.user.id}`} className={buttonClass(result.alreadyConverted ? 'primary' : 'outline')}>
              {result.alreadyConverted ? 'Xem trang chi tiết thành viên' : 'Mở trang chi tiết thành viên'}
            </Link>
            <Button variant={result.alreadyConverted ? 'outline' : 'primary'} onClick={handleCloseModal}>
              {result.alreadyConverted ? 'Đóng' : 'Đã lưu thông tin & Đóng'}
            </Button>
          </div>
        </>
      ) : (
        /* Form chuyển thành viên */
        <form onSubmit={handleSubmit} noValidate>
          {/* Cảnh báo trùng thành viên */}
          {error && (
            <div role="alert" className="admin-note admin-note-red">
              <p>{error.message}</p>
              {error.existingUserId && (
                <Link to={`/admin/members/${error.existingUserId}`} className="underline">
                  Mở hồ sơ thành viên trùng khớp
                </Link>
              )}
            </div>
          )}

          <AdminPanel>
            <h2 className="admin-h2">Thông tin kiểm tra ứng viên</h2>
            <dl className="admin-body admin-fields">
              <div>
                <dt>Họ và tên</dt>
                <dd>{app.applicantName}</dd>
              </div>
              <div>
                <dt>MSSV</dt>
                <dd>{app.studentId}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{app.applicantEmail}</dd>
              </div>
              <div>
                <dt>Khoa / Ngành</dt>
                <dd>
                  {app.faculty || '—'} {app.major ? `(${app.major})` : ''}
                </dd>
              </div>
              <div>
                <dt>Ban chuyên môn nguyện vọng</dt>
                <dd>{app.desiredDepartment?.name ?? 'Chưa chọn'}</dd>
              </div>
            </dl>
          </AdminPanel>

          <AdminPanel>
            <h2 className="admin-h2">Tài khoản thành viên</h2>
            <div className="admin-body admin-form">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="convert-username" className={labelClass}>
                    Tên đăng nhập (username)
                  </label>
                  <button
                    type="button"
                    onClick={handleResetSuggestion}
                    disabled={suggestion.loading || submitting}
                    className="text-[13px] font-bold text-apc-blue hover:underline"
                  >
                    {suggestion.loading ? 'Đang gợi ý...' : 'Lấy lại gợi ý'}
                  </button>
                </div>
                <input
                  id="convert-username"
                  type="text"
                  value={username}
                  onChange={(e) => setCustomUsername(e.target.value.toLowerCase())}
                  placeholder="vd: nguyen.van.a"
                  pattern="^[a-z0-9._-]+$"
                  className={inputClass}
                  aria-invalid={!!error?.fields?.username}
                  required
                  disabled={submitting}
                />
                {error?.fields?.username?.map((msg) => (
                  <p key={msg} className="font-bold text-apc-red">
                    {msg}
                  </p>
                ))}
                <p className="text-[13px] text-muted">
                  3–50 ký tự, chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.
                </p>
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="convert-dept" className={labelClass}>
                  Ban chuyên môn chính thức
                </label>
                <select
                  id="convert-dept"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={inputClass}
                  aria-invalid={!!error?.fields?.departmentId}
                  disabled={submitting || departments.loading}
                >
                  <option value="">Chưa phân ban</option>
                  {departments.data?.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
                {error?.fields?.departmentId?.map((msg) => (
                  <p key={msg} className="font-bold text-apc-red">
                    {msg}
                  </p>
                ))}
              </div>
            </div>
          </AdminPanel>

          <div className="admin-actions mt-2">
            <Button type="button" variant="outline" onClick={handleCloseModal} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting || !username.trim()}>
              {submitting ? 'Đang tạo...' : 'Xác nhận tạo tài khoản'}
            </Button>
          </div>
        </form>
      )}
    </AdminModal>
  )
}
